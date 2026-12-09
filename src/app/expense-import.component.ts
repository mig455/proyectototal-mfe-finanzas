import { Component, DestroyRef, ElementRef, EventEmitter, Input, Output, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { FinanceApi } from './finance-api';
import { Category, Expense } from './finance-data';
import { ImportRow, ImportTable, parseAmount, parseDate, possibleDuplicate } from './import-data';
import { readImportFile } from './import-file';

type ColumnRole = 'fecha' | 'monto' | 'descripcion';

@Component({
  selector: 'app-expense-import',
  imports: [FormsModule],
  templateUrl: './expense-import.component.html',
  styleUrl: './expense-import.component.css',
})
export class ExpenseImportComponent {
  @Input({ required: true }) expenses: readonly Expense[] = [];
  @Input({ required: true }) categories: readonly Category[] = [];
  @Output() saved = new EventEmitter<number>();
  @ViewChild('dialog') private dialog!: ElementRef<HTMLDialogElement>;
  private readonly api = inject(FinanceApi);
  private readonly destroyRef = inject(DestroyRef);
  protected tables: ImportTable[] = [];
  protected tableIndex = 0;
  protected dateColumn = -1;
  protected amountColumn = -1;
  protected descriptionColumn = -1;
  protected activeRole: ColumnRole = 'fecha';
  protected firstRow = 2;
  protected dateFormat: 'DMY' | 'MDY' = 'DMY';
  protected decimal: '.' | ',' = '.';
  protected rows: ImportRow[] = [];
  protected step: 'mapping' | 'preview' = 'mapping';
  protected error = '';
  protected reading = false;
  protected saving = false;
  protected currencyConfirmed = false;
  protected filename = '';

  protected get table(): ImportTable | undefined { return this.tables[this.tableIndex]; }
  protected get columns(): number[] {
    const count = Math.max(0, ...(this.table?.rows.map(row => row.length) ?? []));
    return Array.from({ length: count }, (_, i) => i);
  }
  protected get selected(): ImportRow[] { return this.rows.filter(row => row.selected); }
  protected columnRole(index: number): ColumnRole | null {
    if (this.dateColumn === index) return 'fecha';
    if (this.amountColumn === index) return 'monto';
    if (this.descriptionColumn === index) return 'descripcion';
    return null;
  }
  protected assignedColumn(role: ColumnRole): number {
    return role === 'fecha' ? this.dateColumn : role === 'monto' ? this.amountColumn : this.descriptionColumn;
  }
  protected resetColumns(): void {
    this.dateColumn = -1; this.amountColumn = -1; this.descriptionColumn = -1;
    this.activeRole = 'fecha';
  }
  protected selectColumn(index: number): void {
    const previousRole = this.columnRole(index);
    if (previousRole && previousRole !== this.activeRole) {
      this.error = 'Esta columna ya está asignada. Elige otra o cambia su asignación primero.';
      return;
    }
    if (this.activeRole === 'fecha') this.dateColumn = index;
    else if (this.activeRole === 'monto') this.amountColumn = index;
    else this.descriptionColumn = index;
    this.error = '';
    const next = (['fecha', 'monto', 'descripcion'] as const).find(role => this.assignedColumn(role) < 0);
    if (next) this.activeRole = next;
  }
  protected removeRow(row: ImportRow): void {
    if (!this.saving) this.rows = this.rows.filter(item => item !== row);
  }
  protected async open(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.error = ''; this.reading = true;
    try {
      const tables = await readImportFile(file);
      if (!tables.length) throw new Error('El archivo no contiene hojas con datos.');
      this.tables = tables; this.filename = file.name; this.tableIndex = 0;
      this.resetColumns();
      this.firstRow = 2; this.rows = []; this.step = 'mapping';
      this.currencyConfirmed = false;
      this.dialog.nativeElement.showModal();
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'No se pudo leer el archivo.';
    } finally { this.reading = false; }
  }
  protected preview(): void {
    const table = this.table;
    if (!table || new Set([this.dateColumn, this.amountColumn, this.descriptionColumn]).size !== 3
      || [this.dateColumn, this.amountColumn, this.descriptionColumn].some(column => !this.columns.includes(column))
      || !Number.isInteger(this.firstRow) || this.firstRow < 1 || this.firstRow > table.rows.length) {
      this.error = 'Selecciona tres columnas diferentes y una fila inicial válida.'; return;
    }
    this.rows = table.rows.slice(this.firstRow - 1).map((source, index) => ({
      selected: false, date: parseDate(source[this.dateColumn] ?? '', this.dateFormat),
      amount: parseAmount(source[this.amountColumn] ?? '', table.numericCells?.[this.firstRow - 1 + index]?.[this.amountColumn] ? '.' : this.decimal),
      description: source[this.descriptionColumn] ?? '', categoryId: '', importance: null, source, sourceRow: this.firstRow + index,
    }));
    this.error = ''; this.step = 'preview';
  }
  protected duplicate(row: ImportRow): boolean { return possibleDuplicate(row, this.expenses, this.rows); }
  protected close(): void {
    if (this.saving) return;
    this.dialog.nativeElement.close(); this.rows = []; this.tables = []; this.error = '';
  }
  protected save(): void {
    const rows = this.selected;
    if (!this.currencyConfirmed) { this.error = 'Confirma que los gastos están en soles.'; return; }
    if (!rows.length || rows.length > 500) { this.error = 'Selecciona entre 1 y 500 gastos.'; return; }
    if (rows.some(row => !parseDate(row.date, 'DMY') || row.amount == null || !Number.isFinite(row.amount)
      || row.amount <= 0 || row.amount > 9999999999.99 || Math.abs(row.amount * 100 - Math.round(row.amount * 100)) > 1e-6
      || row.description.length > 300)) {
      this.error = 'Revisa fecha, monto positivo con hasta dos decimales y descripción de hasta 300 caracteres en las filas seleccionadas.'; return;
    }
    this.saving = true; this.error = '';
    this.api.createExpenseBatch(rows.map(row => ({ spentOn: row.date, amount: row.amount!, description: row.description.trim(),
      currency: 'PEN', categoryId: row.categoryId || null, importance: row.importance })))
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => { this.saving = false; this.close(); this.saved.emit(rows.length); },
        error: error => { this.saving = false; this.error = error instanceof Error ? error.message : 'No se pudo guardar el bloque.'; },
      });
  }
}
