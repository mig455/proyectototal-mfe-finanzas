import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SpaceContext } from './space-context';
import { Observable, forkJoin } from 'rxjs';
import { FinanceApi } from './finance-api';
import { Cashback, Category, Expense, ExpenseMonth, Goal, Income, budget, calculateConvertedReport, goalForMonth, monthKey, monthRange, rankedCategories } from './finance-data';
import { ExpenseImportComponent } from './expense-import.component';
import { ExpenseDraft, ExpenseEditorComponent, expenseDraftInput, validExpenseDraft } from './expense-editor.component';
import { CategorySelectComponent } from './category-select.component';
import { apiErrorMessage } from './api-error';
import { fetchMarketRate, MarketRate } from './exchange-rate';

@Component({
  selector: 'app-finance',
  imports: [DecimalPipe, NgTemplateOutlet, FormsModule, MatIconModule, MatTooltipModule, RouterLink, ExpenseImportComponent, ExpenseEditorComponent, CategorySelectComponent],
  providers: [FinanceApi],
  templateUrl: './finance.component.html',
  styleUrls: ['./finance.component.css'],
})
export class FinanceComponent {
  private readonly api = inject(FinanceApi);
  protected readonly space = inject(SpaceContext, { optional: true }) ?? new SpaceContext();
  private readonly destroyRef = inject(DestroyRef);
  @ViewChild('categoryDialog') private categoryDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('editorDialog') private editorDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild(ExpenseEditorComponent) private expenseEditor?: ExpenseEditorComponent;
  protected readonly page = inject(ActivatedRoute).snapshot.data['page'] as string;
  protected readonly expenses = signal<Expense[]>([]);
  protected readonly incomes = signal<Income[]>([]);
  protected readonly expenseCategories = signal<Category[]>([]);
  protected readonly incomeCategories = signal<Category[]>([]);
  protected readonly goals = signal<Goal[]>([]);
  protected readonly cashbacks = signal<Cashback[]>([]);
  protected readonly expenseMonth = signal(monthKey(new Date()));
  protected get monthRangeForExpense() { return monthRange(this.expenseMonth()); }
  protected readonly expenseMonthStatus = signal<ExpenseMonth | null>(null);
  protected readonly monthBusy = signal(false);
  protected readonly expensePage = signal(0);
  protected readonly editingExpense = signal<{ id: string; draft: ExpenseDraft } | null>(null);
  protected readonly expenseEditError = signal('');
  protected readonly expensePageSize = 20;
  protected readonly rankedExpenseCategories = computed(() => rankedCategories(this.expenseCategories(), this.expenses()));
  protected readonly monthExpenses = computed(() => this.expenseMonthStatus() && !this.expenseMonthStatus()!.closed
    ? this.expenses().filter(item => item.spentOn.startsWith(this.expenseMonth() + '-')) : []);
  protected readonly expensePageCount = computed(() => Math.max(1, Math.ceil(this.monthExpenses().length / this.expensePageSize)));
  protected readonly visibleExpenses = computed(() => this.monthExpenses().slice(this.expensePage() * this.expensePageSize, (this.expensePage() + 1) * this.expensePageSize));
  protected readonly expenseTotals = computed(() => {
    const totals = { PEN: 0, USD: 0 };
    for (const item of this.monthExpenses()) {
      const currency = item.currency.trim().toUpperCase();
      if (currency === 'PEN' || currency === 'USD') totals[currency] += Math.round(item.amount * 100);
    }
    return { PEN: totals.PEN / 100, USD: totals.USD / 100 };
  });
  protected readonly otherExpenseCurrencies = computed(() => [...new Set(this.monthExpenses()
    .map(item => item.currency.trim().toUpperCase()).filter(currency => currency !== 'PEN' && currency !== 'USD'))]);
  protected readonly loading = signal(true);
  protected readonly loaded = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly month = signal(monthKey(new Date()));
  protected readonly marketRate = signal<MarketRate | null>(null);
  protected readonly marketError = signal('');
  protected readonly savedRates = signal<ReadonlyMap<string, number> | null>(null);
  protected readonly ratesError = signal('');
  protected rateInput: number | null = null;
  private readonly rateAbort = new AbortController();
  protected readonly range = computed(() => monthRange(this.month()));
  protected converted(from: string, to: string) {
    const result = calculateConvertedReport(this.expenses(), this.incomes(), from, to, this.savedRates() ?? new Map(), this.marketRate()?.usdToPen ?? null);
    if (!this.savedRates() && result.usdTotal > 0) return { ...result, combined: null };
    return result;
  }
  protected readonly currencyReport = computed(() => this.converted(this.range().from, this.range().to));
  protected readonly report = computed(() => this.currencyReport().native);
  protected readonly selectedGoal = computed(() => goalForMonth(this.goals(), this.month()));
  protected readonly scheduledGoal = computed(() => {
    const [year, month] = monthKey(new Date()).split('-').map(Number);
    const next = new Date(Date.UTC(year, month, 1));
    const key = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-01`;
    return this.goals().find(goal => goal.effectiveMonth === key);
  });
  protected readonly budget = computed(() => {
    const report = this.currencyReport().combined;
    return report ? budget(report.income, report.expense, this.selectedGoal()?.savingsPercent) : null;
  });
  protected readonly monthly = computed(() => {
    const [year, month] = this.month().split('-').map(Number);
    return Array.from({ length: 6 }, (_, index) => {
      const date = new Date(Date.UTC(year, month - 1 - index, 1));
      const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
      const range = monthRange(key);
      return { key, ...this.converted(range.from, range.to) };
    });
  });
  protected readonly hasOtherCurrencies = (item: { ignoredCurrencies: string[] }): boolean => item.ignoredCurrencies.length > 0;
  protected readonly today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  protected customFrom = this.range().from;
  protected customTo = this.range().to;
  protected customReport: ReturnType<FinanceComponent['converted']> | null = null;
  protected percent: number | null = null;
  protected categoryKind: 'expenses' | 'incomes' = 'expenses';
  protected categoryName = '';
  protected categoryEditing: Category | null = null;
  protected categoryError = '';
  protected editor: 'goal' | 'expense' | 'income' | 'cashback' | 'redeem' = 'expense';
  protected readonly editorError = signal<string | null>(null);
  protected incomeEditing: Income | null = null;
  protected incomeAmount: number | null = null;
  protected incomeDate = this.today;
  protected incomeDescription = '';
  protected incomeCategory = '';
  protected expenseAmount: number | null = null;
  protected expenseDate = this.today;
  protected expenseDescription = '';
  protected expenseCategory = '';
  protected expenseImportance: number | null = 1;
  protected cashbackDescription = '';
  protected cashbackAmount: number | null = null;
  protected cashbackDate = this.today;
  protected selectedCashback: Cashback | null = null;
  protected redemptionKind: 'spend' | 'receive' = 'spend';
  protected redemptionAmount: number | null = null;
  protected redemptionGross: number | null = null;
  protected redemptionCategory = '';
  protected redemptionDescription = '';
  protected redemptionDate = this.today;
  protected redemptionImportance = 1;

  constructor() {
    this.load();
    if (this.page === 'gastos') this.loadExpenseMonth();
    if (['gastos', 'resumen', 'reportes'].includes(this.page)) this.loadMarketRate();
    if (this.page === 'resumen' || this.page === 'reportes') this.loadRates();
    this.destroyRef.onDestroy(() => this.rateAbort.abort());
  }
  protected loadMarketRate(): void {
    this.marketError.set('');
    fetchMarketRate(this.rateAbort.signal).then(rate => {
      if (this.destroyRef.destroyed) return;
      this.marketRate.set(rate);
      if (this.page === 'gastos' && this.rateInput == null && !this.expenseMonthStatus()?.usdToPen) this.rateInput = rate.usdToPen;
      if (this.customReport) this.runCustom();
    }).catch(error => {
      if (!this.destroyRef.destroyed) this.marketError.set(apiErrorMessage(error, 'No se pudo consultar el tipo de cambio.'));
    });
  }
  protected loadRates(): void {
    this.ratesError.set('');
    this.api.monthRates().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: rates => { this.savedRates.set(new Map(rates.map(item => [item.month, item.usdToPen]))); if (this.customReport) this.runCustom(); },
      error: error => { this.savedRates.set(null); this.ratesError.set(apiErrorMessage(error, 'No se pudieron cargar los tipos de cambio guardados.')); if (this.customReport) this.runCustom(); },
    });
  }
  protected load(): void {
    this.loading.set(true); this.error.set(null);
    forkJoin({ expenses: this.api.expenses(), incomes: this.api.incomes(),
      expenseCategories: this.api.categories('expenses'), incomeCategories: this.api.categories('incomes'),
      goals: this.api.goals(), cashbacks: this.api.cashbacks() })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: data => {
          this.expenses.set(data.expenses); this.incomes.set(data.incomes);
          this.expenseCategories.set(data.expenseCategories); this.incomeCategories.set(data.incomeCategories);
          this.goals.set(data.goals); this.cashbacks.set(data.cashbacks); this.loading.set(false); this.loaded.set(true);
          this.expensePage.update(page => Math.min(page, this.expensePageCount() - 1));
          if (this.customReport) this.runCustom();
        },
        error: error => { if (error?.status === 403 && this.space.id()) this.space.select(null); this.fail(error); },
      });
  }
  protected changeMonth(value: string): void {
    try { monthRange(value); this.month.set(value); this.error.set(null); }
    catch (error) { this.fail(error); }
  }
  protected changeExpenseMonth(value: string): void {
    try { monthRange(value); }
    catch (error) { this.fail(error); return; }
    if (value > monthKey(new Date())) { this.error.set('No se pueden seleccionar meses futuros.'); return; }
    this.cancelExpenseEdit(); this.expenseMonth.set(value); this.expensePage.set(0); this.loadExpenseMonth();
  }
  protected loadExpenseMonth(): void {
    const month = this.expenseMonth();
    this.expenseMonthStatus.set(null); this.monthBusy.set(true); this.error.set(null);
    this.api.expenseMonth(month).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: status => {
        if (this.expenseMonth() !== month) return;
        this.expenseMonthStatus.set(status); this.rateInput = status.usdToPen ?? this.marketRate()?.usdToPen ?? null; this.monthBusy.set(false);
      },
      error: error => { if (this.expenseMonth() === month) { this.monthBusy.set(false); this.fail(error); } },
    });
  }
  protected setMonthClosed(closed: boolean): void {
    const month = this.expenseMonth();
    if (closed && !this.validRate()) { this.error.set('Indica un tipo de cambio válido antes de cerrar el mes.'); return; }
    if (!confirm(closed ? `¿Cerrar ${month}? No podrás registrar ni modificar gastos hasta reabrirlo.` : `¿Reabrir ${month} para registrar o modificar gastos?`)) return;
    this.monthBusy.set(true); this.error.set(null);
    this.api.setExpenseMonth(month, closed, closed ? this.rateInput! : undefined).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: status => { this.cancelExpenseEdit(); this.expenseMonthStatus.set(status); this.expensePage.set(0); this.monthBusy.set(false); },
      error: error => { this.monthBusy.set(false); this.fail(error); },
    });
  }
  private validRate(): boolean {
    const value = this.rateInput;
    return value != null && Number.isFinite(value) && value > 0 && value < 1000000 && Math.abs(value * 1e6 - Math.round(value * 1e6)) < 1e-5;
  }
  protected saveMonthRate(): void {
    if (!this.validRate()) { this.error.set('Indica un tipo de cambio positivo con hasta seis decimales.'); return; }
    const month = this.expenseMonth();
    this.monthBusy.set(true); this.error.set(null);
    this.api.setMonthRate(month, this.rateInput!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: status => { this.expenseMonthStatus.set(status); this.rateInput = status.usdToPen ?? null; this.monthBusy.set(false); this.notice.set('Tipo de cambio guardado.'); },
      error: error => { this.monthBusy.set(false); this.fail(error); },
    });
  }
  protected openExpense(): void { this.expenseEditor?.open(); }
  protected editExpense(expense: Expense): void {
    const currency = expense.currency.trim().toUpperCase();
    if (currency !== 'PEN' && currency !== 'USD') {
      this.error.set('No se puede editar un gasto con una moneda distinta de PEN o USD desde esta pantalla.'); return;
    }
    this.error.set(null); this.expenseEditError.set('');
    this.editingExpense.set({ id: expense.id, draft: { date: expense.spentOn, amount: expense.amount, currency,
      categoryId: expense.categoryId ?? '', importance: expense.importance, description: expense.description ?? '' } });
  }
  protected cancelExpenseEdit(): void {
    if (this.busy()) return;
    this.editingExpense.set(null); this.expenseEditError.set('');
  }
  protected saveExpenseEdit(): void {
    const edit = this.editingExpense();
    if (!edit || this.busy()) return;
    if (!this.expenseMonthStatus() || this.expenseMonthStatus()!.closed || this.monthBusy()) {
      this.expenseEditError.set('El mes de trabajo debe estar abierto.'); return;
    }
    if (!validExpenseDraft(edit.draft, this.expenseMonth())) {
      this.expenseEditError.set('Revisa la fecha del mes, el monto positivo con hasta dos decimales y la descripción.'); return;
    }
    const data = expenseDraftInput(edit.draft);
    this.busy.set(true); this.expenseEditError.set('');
    this.api.updateExpense(edit.id, { ...data, clearImportance: data.importance === null })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => { this.busy.set(false); this.cancelExpenseEdit(); this.notice.set('Gasto actualizado.'); this.load(); },
        error: error => { this.busy.set(false); this.expenseEditError.set(apiErrorMessage(error, 'No se pudo actualizar el gasto.')); },
      });
  }
  protected deleteExpense(expense: Expense): void {
    if (confirm('¿Eliminar este gasto? Se actualizarán los totales y el orden de categorías.'))
      this.mutate(this.api.deleteExpense(expense.id), () => this.notice.set('Gasto eliminado.'));
  }
  protected categoryNameFor(id: string | null): string {
    return this.expenseCategories().find(item => item.id === id)?.name ?? (id ? 'Categoría eliminada' : 'Sin categoría');
  }
  protected incomeCategoryName(id: string | null): string {
    return this.incomeCategories().find(item => item.id === id)?.name ?? 'Sin categoría';
  }
  protected saveGoal(): void {
    if (this.percent == null || !Number.isFinite(this.percent) || this.percent < 0 || this.percent > 100) {
      this.formError('Indica un porcentaje entre 0 y 100.'); return;
    }
    this.mutate(this.api.goal(this.percent), result => {
      this.notice.set(`Porcentaje ${result.savingsPercent}% aplicable desde ${result.effectiveMonth.slice(0, 7)}.`);
      this.percent = null; this.closeEditor();
    });
  }
  protected runCustom(): void {
    try { this.customReport = this.converted(this.customFrom, this.customTo); this.error.set(null); }
    catch (error) { this.customReport = null; this.fail(error); }
  }
  protected openEditor(editor: 'goal' | 'expense' | 'income' | 'cashback' | 'redeem'): void {
    this.editor = editor; this.editorError.set(null); this.error.set(null);
    this.editorDialog?.nativeElement.showModal();
  }
  protected closeEditor(): void {
    if (this.busy()) return;
    if (this.editorDialog?.nativeElement.open) this.editorDialog.nativeElement.close();
    this.editorError.set(null);
    this.percent = null;
    this.expenseAmount = null; this.expenseDate = this.today; this.expenseDescription = ''; this.expenseCategory = ''; this.expenseImportance = 1;
    this.cashbackDescription = ''; this.cashbackAmount = null; this.cashbackDate = this.today;
    this.cancelIncome(); this.selectedCashback = null;
  }
  protected openCategory(category: Category | null = null): void {
    this.categoryEditing = category; this.categoryName = category?.name ?? ''; this.categoryError = '';
    this.categoryDialog?.nativeElement.showModal();
  }
  protected cancelCategory(): void {
    if (this.busy()) return;
    if (this.categoryDialog?.nativeElement.open) this.categoryDialog.nativeElement.close();
    this.categoryEditing = null; this.categoryName = ''; this.categoryError = '';
  }
  protected saveCategory(): void {
    if (!this.categoryName.trim()) { this.categoryError = 'Escribe el nombre de la categoría.'; return; }
    this.busy.set(true); this.categoryError = ''; this.error.set(null); this.notice.set(null);
    this.api.saveCategory(this.categoryKind, this.categoryEditing?.id ?? null, this.categoryName.trim(), this.categoryEditing?.color ?? null)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => { this.busy.set(false); this.cancelCategory(); this.notice.set('Categoría guardada.'); this.load(); },
        error: error => {
          this.busy.set(false);
          this.categoryError = apiErrorMessage(error, 'No se pudo guardar la categoría.');
        },
      });
  }
  protected deleteCategory(category: Category): void {
    const warning = this.categoryKind === 'expenses'
      ? 'Los gastos asociados quedarán sin categoría.' : 'No se puede eliminar si tiene ingresos asociados.';
    if (!confirm(`¿Eliminar "${category.name}"? ${warning}`)) return;
    this.mutate(this.api.deleteCategory(this.categoryKind, category.id), () => this.cancelCategory());
  }
  protected saveExpense(): void {
    if (this.expenseAmount == null || !Number.isFinite(this.expenseAmount) || this.expenseAmount <= 0 || !this.expenseDate) {
      this.formError('Indica un monto positivo y la fecha del gasto.'); return;
    }
    this.mutate(this.api.createExpense({ categoryId: this.expenseCategory || null, amount: this.expenseAmount,
      currency: 'PEN', spentOn: this.expenseDate, description: this.expenseDescription.trim(), importance: this.expenseImportance }),
    () => {
      this.expenseAmount = null; this.expenseDate = this.today; this.expenseDescription = '';
      this.expenseCategory = ''; this.expenseImportance = 1; this.notice.set('Gasto registrado correctamente.'); this.closeEditor();
    });
  }
  protected expensesImported(count: number): void {
    this.notice.set(`Se importaron ${count} gastos.`);
    this.load();
  }
  protected editIncome(income: Income): void {
    this.incomeEditing = income; this.incomeAmount = income.amount; this.incomeDate = income.receivedOn;
    this.incomeDescription = income.description ?? ''; this.incomeCategory = income.categoryId ?? '';
    this.openEditor('income');
  }
  protected cancelIncome(): void {
    this.incomeEditing = null; this.incomeAmount = null; this.incomeDate = this.today; this.incomeDescription = ''; this.incomeCategory = '';
  }
  protected saveIncome(): void {
    if (this.incomeAmount == null || this.incomeAmount <= 0 || !this.incomeDate) { this.formError('Indica un monto positivo y la fecha.'); return; }
    this.mutate(this.api.saveIncome(this.incomeEditing?.id ?? null, { categoryId: this.incomeCategory || null, amount: this.incomeAmount,
      receivedOn: this.incomeDate, description: this.incomeDescription }), () => { this.cancelIncome(); this.closeEditor(); });
  }
  protected deleteIncome(income: Income): void {
    if (confirm('¿Eliminar este ingreso? Cambiarán los totales y el tope de su mes.'))
      this.mutate(this.api.deleteIncome(income.id), () => this.cancelIncome());
  }
  protected createCashback(): void {
    if (!this.cashbackDescription.trim() || !this.cashbackDate || this.cashbackAmount == null || this.cashbackAmount <= 0) {
      this.formError('Indica el concepto, la fecha y un monto positivo.'); return;
    }
    this.mutate(this.api.createCashback({ description: this.cashbackDescription.trim(), earnedOn: this.cashbackDate, amount: this.cashbackAmount }),
      () => { this.cashbackDescription = ''; this.cashbackAmount = null; this.closeEditor(); });
  }
  protected selectCashback(item: Cashback): void {
    this.selectedCashback = item; this.redemptionAmount = null; this.redemptionGross = null; this.redemptionCategory = ''; this.redemptionImportance = 1;
    this.redemptionDescription = item.description; this.redemptionDate = this.today; this.redemptionKind = 'spend';
    this.openEditor('redeem');
  }
  protected redeem(): void {
    const item = this.selectedCashback, amount = this.redemptionAmount;
    if (!item || amount == null || amount <= 0 || amount > item.remaining || !this.redemptionDate) {
      this.formError('Indica un monto válido que no supere el saldo pendiente y una fecha.'); return;
    }
    if (this.redemptionKind === 'spend' && (this.redemptionGross == null || this.redemptionGross < amount)) {
      this.formError('La compra debe valer al menos el cashback usado.'); return;
    }
    this.mutate(this.api.redeemCashback(item.id, this.redemptionKind, { amount, date: this.redemptionDate,
      categoryId: this.redemptionCategory || null, grossAmount: this.redemptionKind === 'spend' ? this.redemptionGross : null,
      description: this.redemptionDescription, importance: this.redemptionKind === 'spend' ? this.redemptionImportance : null }),
    () => { this.closeEditor(); this.notice.set('Cashback aplicado correctamente.'); });
  }
  private mutate<T>(request: Observable<T>, onSuccess: (value: T) => void): void {
    this.busy.set(true); this.error.set(null); this.editorError.set(null); this.notice.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => { this.busy.set(false); onSuccess(result); this.load(); },
      error: error => this.fail(error),
    });
  }
  private fail(error: unknown): void {
    this.loading.set(false); this.busy.set(false);
    this.formError(apiErrorMessage(error, 'No se pudo completar la operación.'));
  }
  private formError(message: string): void {
    if (this.editorDialog?.nativeElement.open) this.editorError.set(message);
    else this.error.set(message);
  }
}
