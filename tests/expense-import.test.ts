import '@angular/compiler';
import { Injector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { of, throwError } from 'rxjs';
import { FinanceApi } from '../src/app/finance-api';
import { ExpenseImportComponent } from '../src/app/expense-import.component';

class ImportEditor extends ExpenseImportComponent {
  setup() {
    this.tables = [{ name: 'Hoja', rows: [['Fecha', 'Monto', 'Detalle'], ['02/01/2026', '-12.50', 'Compra']] }];
    this.dateColumn = 0; this.amountColumn = 1; this.descriptionColumn = 2;
    this.preview();
  }
  get items() { return this.rows; }
  get message() { return this.error; }
  choose(index: number) { this.selectColumn(index); }
  chooseRole(role: 'fecha' | 'monto' | 'descripcion') { this.activeRole = role; }
  get mapping() { return [this.dateColumn, this.amountColumn, this.descriptionColumn]; }
  discard(index: number) { this.removeRow(this.items[index]); }
  confirmCurrency() { this.currencyConfirmed = true; }
  submit() { this.save(); }
}
test('requires explicit selection and currency, then submits a single block', () => {
  let payload: unknown;
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {
    createExpenseBatch: (input: unknown) => { payload = input; return throwError(() => new Error('servidor no disponible')); },
  } }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ImportEditor());
  editor.setup();
  assert.equal(editor.items[0].selected, false);
  assert.equal(editor.items[0].amount, 12.5);
  editor.items[0].selected = true;
  editor.submit();
  assert.match(editor.message, /soles/);
  assert.equal(payload, undefined);
  editor.confirmCurrency();
  editor.submit();
  assert.deepEqual(payload, [{ spentOn: '2026-01-02', amount: 12.5, description: 'Compra', currency: 'PEN', categoryId: null, importance: null }]);
  assert.match(editor.message, /servidor no disponible/);
  assert.equal(editor.items[0].selected, true);
  injector.destroy();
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
  editor.discard(0);
  assert.equal(editor.items.length, 0);
  injector.destroy();
});
test('does not send invalid rows', () => {
  let calls = 0;
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {
    createExpenseBatch: () => { calls++; return of([]); },
  } }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ImportEditor());
  editor.setup(); editor.items[0].selected = true; editor.items[0].date = ''; editor.confirmCurrency(); editor.submit();
  assert.equal(calls, 0);
  assert.match(editor.message, /Revisa fecha/);
  injector.destroy();
});
