import '@angular/compiler';
import { Injector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Subject } from 'rxjs';
import { FinanceApi } from '../src/app/finance-api';
import { Expense } from '../src/app/finance-data';
import { ExpenseEditorComponent } from '../src/app/expense-editor.component';

class Editor extends ExpenseEditorComponent {
  addRow() { this.add(); }
  fill(index: number, amount: number, date: string, currency: 'PEN' | 'USD') {
    Object.assign(this.rows()[index], { amount, date, currency });
  }
  saveRows() { this.save(); }
  get message() { return this.error; }
  get count() { return this.rows().length; }
}

test('saves several same-month expenses atomically and preserves rows on failure', () => {
  const response = new Subject<Expense[]>();
  let payload: unknown;
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {
    createExpenseBatch: (data: unknown) => { payload = data; return response; },
  } }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new Editor());
  editor.month = '2026-02';
  const dialog = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  Object.assign(editor, { dialog: { nativeElement: dialog } });
  editor.open();
  assert.equal(editor.count, 1);
  editor.addRow();
  assert.equal(editor.count, 2);
  editor.fill(0, 12.5, '2026-02-01', 'PEN');
  editor.fill(1, 4, '2026-03-01', 'USD');
  editor.saveRows();
  assert.equal(payload, undefined);
  assert.match(editor.message, /fecha del mes/);
  editor.fill(1, 4, '2026-02-03', 'USD'); editor.saveRows();
  assert.deepEqual(payload, [
    { spentOn: '2026-02-01', amount: 12.5, currency: 'PEN', categoryId: null, importance: 1, description: '' },
    { spentOn: '2026-02-03', amount: 4, currency: 'USD', categoryId: null, importance: 1, description: '' },
  ]);
  response.error(new Error('Error al guardar'));
  assert.equal(editor.count, 2);
  assert.equal(dialog.open, true);
  assert.equal(editor.message, 'Error al guardar');
  injector.destroy();
});

test('edits one existing expense without changing its id or month', () => {
  const response = new Subject<Expense>();
  let payload: unknown;
  const injector = createEnvironmentInjector([{ provide: FinanceApi, useValue: {
    updateExpense: (id: string, data: unknown) => { payload = { id, data }; return response; },
  } }], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new Editor());
  editor.month = '2026-02';
  const dialog = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  Object.assign(editor, { dialog: { nativeElement: dialog } });
  const item: Expense = { id: 'id', spentOn: '2026-02-02', amount: 2, currency: 'USD', categoryId: null, importance: null, description: null };
  editor.open(item); editor.fill(0, 3, '2026-02-04', 'USD'); editor.saveRows();
  assert.deepEqual(payload, { id: 'id', data: { spentOn: '2026-02-04', amount: 3, currency: 'USD', categoryId: null, importance: null, description: '', clearImportance: true } });
  response.next(item);
  assert.equal(dialog.open, false);
  injector.destroy();
});
