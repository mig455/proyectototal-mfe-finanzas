import '@angular/compiler';
import { Injector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { of, throwError } from 'rxjs';
import { FinanceApi } from '../src/app/finance-api';
import { FinanceComponent } from '../src/app/finance.component';

class ExpenseEditor extends FinanceComponent {
  fill(amount: number, date: string) {
    this.expenseAmount = amount; this.expenseDate = date; this.expenseCategory = 'food';
    this.expenseDescription = '  Almuerzo  '; this.expenseImportance = 4;
  }
  save() { this.saveExpense(); }
  get message() { return this.error(); }
  get success() { return this.notice(); }
  get amount() { return this.expenseAmount; }
}

test('registers a PEN expense, refreshes data and resets the form only after success', () => {
  let payload: unknown;
  let loads = 0;
  const api = {
    expenseMonth: () => of({ month: '', closed: false }), expenses: () => { loads++; return of([]); },
    incomes: () => of([]), categories: () => of([]), goals: () => of([]), cashbacks: () => of([]),
    createExpense: (input: unknown) => { payload = input; return of({}); },
  };
  const injector = createEnvironmentInjector([
    { provide: ActivatedRoute, useValue: { snapshot: { data: { page: 'gastos' } } } },
    { provide: FinanceApi, useValue: api },
  ], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ExpenseEditor());
  editor.fill(0, '2026-12-07');
  editor.save();
  assert.equal(payload, undefined);
  assert.match(editor.message!, /monto positivo/);
  editor.fill(25.5, '2026-12-07');
  editor.save();
  assert.deepEqual(payload, { categoryId: 'food', amount: 25.5, currency: 'PEN', spentOn: '2026-12-07', description: 'Almuerzo', importance: 4 });
  assert.equal(loads, 2);
  assert.equal(editor.amount, null);
  assert.match(editor.success!, /registrado/);
  injector.destroy();
});

test('keeps expense inputs and reports failures', () => {
  const injector = createEnvironmentInjector([
    { provide: ActivatedRoute, useValue: { snapshot: { data: { page: 'gastos' } } } },
    { provide: FinanceApi, useValue: {
      expenseMonth: () => of({ month: '', closed: false }), expenses: () => of([]), incomes: () => of([]), categories: () => of([]), goals: () => of([]), cashbacks: () => of([]),
      createExpense: () => throwError(() => new Error('No disponible')),
    } },
  ], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new ExpenseEditor());
  editor.fill(25.5, '2026-12-07');
  editor.save();
  assert.equal(editor.message, 'No disponible');
  assert.equal(editor.amount, 25.5);
  injector.destroy();
});
