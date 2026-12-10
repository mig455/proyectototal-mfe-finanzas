import '@angular/compiler';
import { Injector, computed, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import ExcelJS from 'exceljs';
import { of, throwError } from 'rxjs';
import { FinanceApi } from '../src/app/finance-api';
import { ExpenseImportComponent } from '../src/app/expense-import.component';

class ImportEditor extends ExpenseImportComponent {
  setup() {
    this.month = '2026-01'; this.monthOpen = true;
    this.tables = [{ name: 'Hoja', rows: [['Fecha', 'Monto', 'Detalle'], ['02/01/2026', '-12.50', 'Compra'], ['03/01/2026', '10', 'Otra']] }];
    this.dateColumn = 0; this.amountColumn = 1; this.descriptionColumn = 2;
    this.preview();
  }
  get items() { return this.rows; }
  get message() { return this.error; }
  choose(index: number) { this.selectColumn(index); }
  chooseRole(role: 'fecha' | 'monto' | 'descripcion') { this.activeRole = role; }
  get mapping() { return [this.dateColumn, this.amountColumn, this.descriptionColumn]; }
  discard(index: number) { this.removeRow(this.items[index]); }
  selectEvery(value: boolean) { this.selectAll(value); }
  get all() { return this.allSelected; }
  get partial() { return this.partiallySelected; }
  duplicateRows(count: number) { this.rows = Array.from({ length: count }, () => ({ ...this.rows[0], selected: true })); }
  submit() { this.save(); }
  read(file: File) {
    const event = new Event('change');
    Object.defineProperty(event, 'target', { value: { files: [file], value: 'selected' } });
    return this.open(event);
  }
  get loading() { return this.reading(); }
  get firstTable() { return this.table; }
}
test('selects all, supports partial and removed rows, and submits currencies per row', () => {
  let payload: unknown;
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {
    createExpenseBatch: (input: unknown) => { payload = input; return throwError(() => new Error('servidor no disponible')); },
  } }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ImportEditor());
  editor.setup();
  assert.equal(editor.items[0].selected, false);
  assert.equal(editor.items[0].amount, 12.5);
  assert.deepEqual(editor.items.map(item => item.importance), [1, 1]);
  editor.submit();
  assert.match(editor.message, /Selecciona entre/);
  assert.equal(payload, undefined);
  editor.selectEvery(true);
  assert.equal(editor.all, true);
  editor.items[1].selected = false;
  assert.equal(editor.partial, true);
  editor.selectEvery(false);
  assert.equal(editor.partial, false);
  editor.selectEvery(true);
  editor.items[1].currency = 'USD';
  editor.items[1].importance = null;
  editor.submit();
  assert.deepEqual(payload, [
    { spentOn: '2026-01-02', amount: 12.5, description: 'Compra', currency: 'PEN', categoryId: null, importance: 1 },
    { spentOn: '2026-01-03', amount: 10, description: 'Otra', currency: 'USD', categoryId: null, importance: null },
  ]);
  assert.match(editor.message, /servidor no disponible/);
  assert.equal(editor.items[0].selected, true);
  injector.destroy();
});
test('notifies the view when asynchronous file reading succeeds or fails', async () => {
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {} }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ImportEditor());
  let opened = 0;
  Object.assign(editor, { dialog: { nativeElement: { showModal: () => { opened++; } } } });
  const view = computed(() => ({ loading: editor.loading, table: editor.firstTable, error: editor.message }));
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Movimientos').addRow(['Fecha', 'Monto', 'Descripción']);
  const buffer = await workbook.xlsx.writeBuffer();
  const reading = editor.read(new File([new Uint8Array(buffer)], 'movimientos.xlsx'));
  assert.equal(view().loading, true);
  await reading;
  assert.equal(view().loading, false);
  assert.equal(view().table?.name, 'Movimientos');
  assert.equal(opened, 1);
  const failing = editor.read(new File(['x'], 'estado.xls'));
  assert.equal(view().loading, true);
  await failing;
  assert.equal(view().loading, false);
  assert.match(view().error, /Formato no admitido/);
  injector.destroy();
});
test('does not open the import dialog after the component is destroyed', async () => {
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {} }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ImportEditor());
  let opened = false;
  Object.assign(editor, { dialog: { nativeElement: { showModal: () => { opened = true; } } } });
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Movimientos').addRow(['Fecha']);
  const buffer = new Uint8Array(await workbook.xlsx.writeBuffer()).buffer;
  let finish!: (value: ArrayBuffer) => void;
  const file = new File(['x'], 'movimientos.xlsx');
  Object.defineProperty(file, 'arrayBuffer', { value: () => new Promise<ArrayBuffer>(resolve => { finish = resolve; }) });
  const reading = editor.read(file);
  injector.destroy();
  finish(buffer);
  await reading;
  assert.equal(opened, false);
});
test('maps columns through selection, prevents collisions and removes the intended source row', () => {
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {} }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ImportEditor());
  editor.choose(2); editor.choose(1); editor.choose(0);
  assert.deepEqual(editor.mapping, [2, 1, 0]);
  editor.chooseRole('fecha'); editor.choose(1);
  assert.deepEqual(editor.mapping, [2, 1, 0]);
  assert.match(editor.message, /ya está asignada/);
  editor.setup();
  assert.equal(editor.items[0].sourceRow, 2);
  editor.items[0].selected = true;
  assert.equal(editor.partial, true);
  editor.discard(0);
  assert.equal(editor.items.length, 1);
  assert.equal(editor.partial, false);
  editor.selectEvery(true);
  assert.equal(editor.all, true);
  editor.discard(0);
  assert.equal(editor.all, false);
  injector.destroy();
});
test('does not send invalid rows', () => {
  let calls = 0;
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {
    createExpenseBatch: () => { calls++; return of([]); },
  } }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ImportEditor());
  editor.setup(); editor.items[0].selected = true; editor.items[0].date = ''; editor.submit();
  assert.equal(calls, 0);
  assert.match(editor.message, /Revisa fecha/);
  injector.destroy();
});
test('does not send more than 500 selected rows', () => {
  let calls = 0;
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {
    createExpenseBatch: () => { calls++; return of([]); },
  } }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ImportEditor());
  editor.setup(); editor.duplicateRows(501); editor.submit();
  assert.equal(calls, 0);
  assert.match(editor.message, /500/);
  injector.destroy();
});
test('rejects selected rows outside the selected month or when it is closed', () => {
  let calls = 0;
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {
    createExpenseBatch: () => { calls++; return of([]); },
  } }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ImportEditor());
  editor.setup(); editor.selectEvery(true); editor.items[1].date = '2026-02-01'; editor.submit();
  assert.equal(calls, 0); assert.match(editor.message, /mes de trabajo/);
  editor.items[1].date = '2026-01-03'; editor.monthOpen = false; editor.submit();
  assert.equal(calls, 0); assert.match(editor.message, /mes de trabajo/);
  injector.destroy();
});
