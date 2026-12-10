import { Component, DestroyRef, ElementRef, EventEmitter, Input, Output, ViewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { Observable } from 'rxjs';
import { CategorySelectComponent } from './category-select.component';
import { FinanceApi, ExpenseInput } from './finance-api';
import { Category, Expense, monthRange } from './finance-data';
import { parseDate } from './import-data';
import { apiErrorMessage } from './api-error';

export interface ExpenseDraft {
  date: string;
  amount: number | null;
  currency: 'PEN' | 'USD';
  categoryId: string;
  importance: number | null;
  description: string;
}

export function validExpenseDraft(row: ExpenseDraft, month: string): boolean {
  const bounds = monthRange(month);
  return row.date >= bounds.from && row.date <= bounds.to && parseDate(row.date, 'DMY') === row.date
    && row.amount != null && Number.isFinite(row.amount) && row.amount > 0 && row.amount <= 9999999999.99
    && Math.abs(row.amount * 100 - Math.round(row.amount * 100)) <= 1e-6
    && row.description.length <= 300 && ['PEN', 'USD'].includes(row.currency);
}

export function expenseDraftInput(row: ExpenseDraft): ExpenseInput {
  return { spentOn: row.date, amount: row.amount!, currency: row.currency, categoryId: row.categoryId || null,
    importance: row.importance, description: row.description.trim() };
}

@Component({
  selector: 'app-expense-editor',
  imports: [FormsModule, MatIconModule, CategorySelectComponent],
  templateUrl: './expense-editor.component.html',
  styleUrl: './expense-editor.component.css',
})
export class ExpenseEditorComponent {
  @Input({ required: true }) month = '';
  @Input({ required: true }) categories: readonly Category[] = [];
  @Output() saved = new EventEmitter<void>();
  @ViewChild('dialog') private dialog!: ElementRef<HTMLDialogElement>;
  private readonly api = inject(FinanceApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly rows = signal<ExpenseDraft[]>([]);
  protected editing: Expense | null = null;
  protected readonly saving = signal(false);
  protected error = '';

  protected get bounds() { return monthRange(this.month); }
  open(expense: Expense | null = null): void {
    this.editing = expense;
    this.error = '';
    this.rows.set(expense ? [{ date: expense.spentOn, amount: expense.amount,
      currency: expense.currency.trim().toUpperCase() === 'USD' ? 'USD' : 'PEN', categoryId: expense.categoryId ?? '',
      importance: expense.importance, description: expense.description ?? '' }] : [this.newRow()]);
    this.dialog.nativeElement.showModal();
  }
  protected newRow(): ExpenseDraft {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    return { date: today.startsWith(this.month) ? today : this.bounds.from, amount: null, currency: 'PEN', categoryId: '', importance: 1, description: '' };
  }
  protected add(): void { if (!this.saving() && this.rows().length < 500) this.rows.update(rows => [...rows, this.newRow()]); }
  protected remove(row: ExpenseDraft): void { if (!this.saving()) this.rows.update(rows => rows.filter(item => item !== row)); }
  protected close(): void {
    if (this.saving()) return;
    this.dialog.nativeElement.close(); this.rows.set([]); this.error = '';
  }
  protected save(): void {
    if (this.saving()) return;
    if (!this.rows().length || this.rows().length > 500) { this.error = 'Agrega entre 1 y 500 gastos.'; return; }
    if (this.rows().some(row => !validExpenseDraft(row, this.month))) {
      this.error = 'Revisa la fecha del mes, el monto positivo con hasta dos decimales y la descripción de cada fila.'; return;
    }
    const data = this.rows().map(expenseDraftInput);
    this.saving.set(true); this.error = '';
    const request: Observable<Expense | Expense[]> = this.editing
      ? this.api.updateExpense(this.editing.id, { ...data[0], clearImportance: data[0].importance === null })
      : this.api.createExpenseBatch(data);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.saving.set(false); this.close(); this.saved.emit(); },
      error: error => { this.error = apiErrorMessage(error, 'No se pudieron guardar los gastos.'); this.saving.set(false); },
    });
  }
}
