import { DecimalPipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Observable, forkJoin } from 'rxjs';
import { FinanceApi } from './finance-api';
import { Cashback, Category, Expense, Goal, Income, budget, calculateReport, goalForMonth, monthKey, monthRange } from './finance-data';
import { ExpenseImportComponent } from './expense-import.component';

@Component({
  selector: 'app-finance',
  imports: [DecimalPipe, FormsModule, ExpenseImportComponent],
  providers: [FinanceApi],
  templateUrl: './finance.component.html',
  styleUrls: ['./finance.component.css'],
})
export class FinanceComponent {
  private readonly api = inject(FinanceApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly page = inject(ActivatedRoute).snapshot.data['page'] as string;
  protected readonly expenses = signal<Expense[]>([]);
  protected readonly incomes = signal<Income[]>([]);
  protected readonly expenseCategories = signal<Category[]>([]);
  protected readonly incomeCategories = signal<Category[]>([]);
  protected readonly goals = signal<Goal[]>([]);
  protected readonly cashbacks = signal<Cashback[]>([]);
  protected readonly loading = signal(true);
  protected readonly loaded = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly month = signal(monthKey(new Date()));
  protected readonly range = computed(() => monthRange(this.month()));
  protected readonly report = computed(() => calculateReport(this.expenses(), this.incomes(), this.range().from, this.range().to));
  protected readonly selectedGoal = computed(() => goalForMonth(this.goals(), this.month()));
  protected readonly scheduledGoal = computed(() => {
    const [year, month] = monthKey(new Date()).split('-').map(Number);
    const next = new Date(Date.UTC(year, month, 1));
    const key = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-01`;
    return this.goals().find(goal => goal.effectiveMonth === key);
  });
  protected readonly budget = computed(() => budget(this.report().income, this.report().expense, this.selectedGoal()?.savingsPercent));
  protected readonly monthly = computed(() => {
    const [year, month] = this.month().split('-').map(Number);
    return Array.from({ length: 6 }, (_, index) => {
      const date = new Date(Date.UTC(year, month - 1 - index, 1));
      const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
      const range = monthRange(key);
      return { key, ...calculateReport(this.expenses(), this.incomes(), range.from, range.to) };
    });
  });
  protected readonly hasOtherCurrencies = (item: { ignoredCurrencies: string[] }): boolean => item.ignoredCurrencies.length > 0;
  protected readonly today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  protected customFrom = this.range().from;
  protected customTo = this.range().to;
  protected customReport: ReturnType<typeof calculateReport> | null = null;
  protected percent: number | null = null;
  protected categoryKind: 'expenses' | 'incomes' = 'expenses';
  protected categoryName = '';
  protected categoryEditing: Category | null = null;
  protected incomeEditing: Income | null = null;
  protected incomeAmount: number | null = null;
  protected incomeDate = this.today;
  protected incomeDescription = '';
  protected incomeCategory = '';
  protected expenseAmount: number | null = null;
  protected expenseDate = this.today;
  protected expenseDescription = '';
  protected expenseCategory = '';
  protected expenseImportance: number | null = null;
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
  protected redemptionImportance = 3;

  constructor() { this.load(); }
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
          if (this.customReport) this.runCustom();
        },
        error: error => this.fail(error),
      });
  }
  protected changeMonth(value: string): void {
    try { monthRange(value); this.month.set(value); this.error.set(null); }
    catch (error) { this.fail(error); }
  }
  protected categoryNameFor(id: string | null): string {
    return this.expenseCategories().find(item => item.id === id)?.name ?? (id ? 'Categoría eliminada' : 'Sin categoría');
  }
  protected incomeCategoryName(id: string | null): string {
    return this.incomeCategories().find(item => item.id === id)?.name ?? 'Sin categoría';
  }
  protected saveGoal(): void {
    if (this.percent == null || !Number.isFinite(this.percent) || this.percent < 0 || this.percent > 100) {
      this.error.set('Indica un porcentaje entre 0 y 100.'); return;
    }
    this.mutate(this.api.goal(this.percent), result => {
      this.notice.set(`Porcentaje ${result.savingsPercent}% aplicable desde ${result.effectiveMonth.slice(0, 7)}.`);
      this.percent = null;
    });
  }
  protected runCustom(): void {
    try { this.customReport = calculateReport(this.expenses(), this.incomes(), this.customFrom, this.customTo); this.error.set(null); }
    catch (error) { this.customReport = null; this.fail(error); }
  }
  protected editCategory(category: Category): void { this.categoryEditing = category; this.categoryName = category.name; }
  protected cancelCategory(): void { this.categoryEditing = null; this.categoryName = ''; }
  protected saveCategory(): void {
    if (!this.categoryName.trim()) { this.error.set('Escribe el nombre de la categoría.'); return; }
    this.mutate(this.api.saveCategory(this.categoryKind, this.categoryEditing?.id ?? null, this.categoryName.trim(), this.categoryEditing?.color ?? null), () => this.cancelCategory());
  }
  protected deleteCategory(category: Category): void {
    const warning = this.categoryKind === 'expenses'
      ? 'Los gastos asociados quedarán sin categoría.' : 'No se puede eliminar si tiene ingresos asociados.';
    if (!confirm(`¿Eliminar "${category.name}"? ${warning}`)) return;
    this.mutate(this.api.deleteCategory(this.categoryKind, category.id), () => this.cancelCategory());
  }
  protected saveExpense(): void {
    if (this.expenseAmount == null || !Number.isFinite(this.expenseAmount) || this.expenseAmount <= 0 || !this.expenseDate) {
      this.error.set('Indica un monto positivo y la fecha del gasto.'); return;
    }
    this.mutate(this.api.createExpense({ categoryId: this.expenseCategory || null, amount: this.expenseAmount,
      currency: 'PEN', spentOn: this.expenseDate, description: this.expenseDescription.trim(), importance: this.expenseImportance }),
    () => {
      this.expenseAmount = null; this.expenseDate = this.today; this.expenseDescription = '';
      this.expenseCategory = ''; this.expenseImportance = null; this.notice.set('Gasto registrado correctamente.');
    });
  }
  protected expensesImported(count: number): void {
    this.notice.set(`Se importaron ${count} gastos.`);
    this.load();
  }
  protected editIncome(income: Income): void {
    this.incomeEditing = income; this.incomeAmount = income.amount; this.incomeDate = income.receivedOn;
    this.incomeDescription = income.description ?? ''; this.incomeCategory = income.categoryId ?? '';
  }
  protected cancelIncome(): void {
    this.incomeEditing = null; this.incomeAmount = null; this.incomeDate = this.today; this.incomeDescription = ''; this.incomeCategory = '';
  }
  protected saveIncome(): void {
    if (this.incomeAmount == null || this.incomeAmount <= 0 || !this.incomeDate) { this.error.set('Indica un monto positivo y la fecha.'); return; }
    this.mutate(this.api.saveIncome(this.incomeEditing?.id ?? null, { categoryId: this.incomeCategory || null, amount: this.incomeAmount,
      receivedOn: this.incomeDate, description: this.incomeDescription }), () => this.cancelIncome());
  }
  protected deleteIncome(income: Income): void {
    if (confirm('¿Eliminar este ingreso? Cambiarán los totales y el tope de su mes.'))
      this.mutate(this.api.deleteIncome(income.id), () => this.cancelIncome());
  }
  protected createCashback(): void {
    if (!this.cashbackDescription.trim() || !this.cashbackDate || this.cashbackAmount == null || this.cashbackAmount <= 0) {
      this.error.set('Indica el concepto, la fecha y un monto positivo.'); return;
    }
    this.mutate(this.api.createCashback({ description: this.cashbackDescription.trim(), earnedOn: this.cashbackDate, amount: this.cashbackAmount }),
      () => { this.cashbackDescription = ''; this.cashbackAmount = null; });
  }
  protected selectCashback(item: Cashback): void {
    this.selectedCashback = item; this.redemptionAmount = null; this.redemptionGross = null; this.redemptionCategory = '';
    this.redemptionDescription = item.description; this.redemptionDate = this.today; this.redemptionKind = 'spend';
  }
  protected redeem(): void {
    const item = this.selectedCashback, amount = this.redemptionAmount;
    if (!item || amount == null || amount <= 0 || amount > item.remaining || !this.redemptionDate) {
      this.error.set('Indica un monto válido que no supere el saldo pendiente y una fecha.'); return;
    }
    if (this.redemptionKind === 'spend' && (this.redemptionGross == null || this.redemptionGross < amount)) {
      this.error.set('La compra debe valer al menos el cashback usado.'); return;
    }
    this.mutate(this.api.redeemCashback(item.id, this.redemptionKind, { amount, date: this.redemptionDate,
      categoryId: this.redemptionCategory || null, grossAmount: this.redemptionKind === 'spend' ? this.redemptionGross : null,
      description: this.redemptionDescription, importance: this.redemptionKind === 'spend' ? this.redemptionImportance : null }),
    () => { this.selectedCashback = null; this.notice.set('Cashback aplicado correctamente.'); });
  }
  private mutate<T>(request: Observable<T>, onSuccess: (value: T) => void): void {
    this.busy.set(true); this.error.set(null); this.notice.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => { this.busy.set(false); onSuccess(result); this.load(); },
      error: error => this.fail(error),
    });
  }
  private fail(error: unknown): void {
    this.loading.set(false); this.busy.set(false);
    this.error.set(error instanceof Error ? error.message : 'No se pudo completar la operación.');
  }
}
