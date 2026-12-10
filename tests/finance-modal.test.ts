import '@angular/compiler';
import { Injector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Subject, of } from 'rxjs';
import { FinanceApi } from '../src/app/finance-api';
import { Income } from '../src/app/finance-data';
import { FinanceComponent } from '../src/app/finance.component';

class FinanceEditor extends FinanceComponent {
  edit(item: Income) { this.editIncome(item); }
  save() { this.saveIncome(); }
  cancel() { this.closeEditor(); }
  get modalMessage() { return this.editorError(); }
  get currentIncome() { return this.incomeAmount; }
}

test('income editor keeps the dialog and values on failure and closes after success', () => {
  let response = new Subject<Income>();
  const requests: unknown[][] = [];
  const injector = createEnvironmentInjector([
    { provide: ActivatedRoute, useValue: { snapshot: { data: { page: 'ingresos' } } } },
    { provide: FinanceApi, useValue: {
      expenses: () => of([]), incomes: () => of([]), categories: () => of([]), goals: () => of([]), cashbacks: () => of([]),
      saveIncome: (...args: unknown[]) => { requests.push(args); return response; },
    } },
  ], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new FinanceEditor());
  const dialog = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  Object.assign(editor, { editorDialog: { nativeElement: dialog } });
  const income: Income = { id: 'one', amount: 25, receivedOn: '2026-12-01', description: 'Sueldo', categoryId: null };
  editor.edit(income);
  assert.equal(dialog.open, true);
  editor.save();
  editor.cancel();
  assert.equal(dialog.open, true);
  response.error(new Error('No disponible'));
  assert.equal(editor.modalMessage, 'No disponible');
  assert.equal(editor.currentIncome, 25);
  response = new Subject<Income>();
  editor.save();
  assert.equal(requests[1][0], 'one');
  response.next(income);
  assert.equal(dialog.open, false);
  assert.equal(editor.currentIncome, null);
  injector.destroy();
});
