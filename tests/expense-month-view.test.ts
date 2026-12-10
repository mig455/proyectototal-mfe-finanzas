import '@angular/compiler';
import { Injector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Subject, of } from 'rxjs';
import { FinanceApi } from '../src/app/finance-api';
import { Expense, monthKey } from '../src/app/finance-data';
import { FinanceComponent } from '../src/app/finance.component';

class MonthView extends FinanceComponent {
  get workingMonth() { return this.expenseMonth(); }
  get displayed() { return this.visibleExpenses(); }
  get totals() { return this.expenseTotals(); }
  get pages() { return this.expensePageCount(); }
  next() { this.expensePage.set(1); }
  change(value: string) { this.changeExpenseMonth(value); }
  edit(item: Expense) { this.editExpense(item); }
  save() { this.saveExpenseEdit(); }
  cancel() { this.cancelExpenseEdit(); }
  setAmount(value: number) { this.editingExpense()!.draft.amount = value; }
  get draft() { return this.editingExpense(); }
  get editError() { return this.expenseEditError(); }
  get isBusy() { return this.busy(); }
  setRate(value: number | null) { this.rateInput = value; }
  saveRate() { this.saveMonthRate(); }
  closeMonth() { this.setMonthClosed(true); }
  get message() { return this.error(); }
  get isLoading() { return this.loading(); }
  get isLoaded() { return this.loaded(); }
}

test('paginates only the open working month and sums all its rows by currency', () => {
  const current = monthKey(new Date());
  const [year, month] = current.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 2, 1));
  const previous = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  const expenses: Expense[] = Array.from({ length: 21 }, (_, i) => ({
    id: String(i), spentOn: `${current}-01`, amount: 0.1, currency: 'PEN', categoryId: null, importance: null, description: null,
  }));
  expenses.push({ id: 'usd', spentOn: `${current}-02`, amount: 2, currency: 'USD', categoryId: null, importance: null, description: null });
  expenses.push({ id: 'old', spentOn: `${previous}-01`, amount: 900, currency: 'PEN', categoryId: null, importance: null, description: null });
  const injector = createEnvironmentInjector([
    { provide: ActivatedRoute, useValue: { snapshot: { data: { page: 'gastos' } } } },
    { provide: FinanceApi, useValue: {
      expenses: () => of(expenses), incomes: () => of([]), categories: () => of([]), goals: () => of([]), cashbacks: () => of([]),
      expenseMonth: (value: string) => of({ month: value, closed: value === previous }),
    } },
  ], Injector.NULL);
  const view = runInInjectionContext(injector, () => new MonthView());
  assert.equal(view.workingMonth, current);
  assert.equal(view.displayed.length, 20);
  assert.equal(view.pages, 2);
  assert.deepEqual(view.totals, { PEN: 2.1, USD: 2 });
  view.next();
  assert.equal(view.displayed.length, 2);
  view.change(previous);
  assert.equal(view.displayed.length, 0);
  assert.deepEqual(view.totals, { PEN: 0, USD: 0 });
  assert.equal(view.pages, 1);
  injector.destroy();
});

test('keeps loaded expenses available while refresh is pending or fails', () => {
  const current = monthKey(new Date());
  const expense: Expense = { id: 'one', spentOn: `${current}-01`, amount: 10, currency: 'PEN',
    categoryId: null, importance: 1, description: 'Compra' };
  const refresh = new Subject<Expense[]>();
  let calls = 0;
  const injector = createEnvironmentInjector([
    { provide: ActivatedRoute, useValue: { snapshot: { data: { page: 'gastos' } } } },
    { provide: FinanceApi, useValue: {
      expenses: () => ++calls === 1 ? of([expense]) : refresh,
      incomes: () => of([]), categories: () => of([]), goals: () => of([]), cashbacks: () => of([]),
      expenseMonth: (month: string) => of({ month, closed: false }),
      updateExpense: () => of(expense),
    } },
  ], Injector.NULL);
  const view = runInInjectionContext(injector, () => new MonthView());
  view.edit(expense); view.save();
  assert.equal(view.isLoading, true);
  assert.equal(view.isLoaded, true);
  assert.equal(view.displayed[0].id, expense.id);
  refresh.error(new Error('Actualización fallida'));
  assert.equal(view.isLoading, false);
  assert.equal(view.isLoaded, true);
  assert.equal(view.displayed[0].id, expense.id);
  assert.equal(view.message, 'Actualización fallida');
  injector.destroy();
});

test('validates and saves a monthly rate before closing atomically', () => {
  const requests: unknown[] = [];
  const current = monthKey(new Date());
  const injector = createEnvironmentInjector([
    { provide: ActivatedRoute, useValue: { snapshot: { data: { page: 'gastos' } } } },
    { provide: FinanceApi, useValue: {
      expenses: () => of([]), incomes: () => of([]), categories: () => of([]), goals: () => of([]), cashbacks: () => of([]),
      expenseMonth: (month: string) => of({ month, closed: false, usdToPen: 3.5 }),
      setMonthRate: (month: string, rate: number) => { requests.push(['save', month, rate]); return of({ month, closed: false, usdToPen: rate }); },
      setExpenseMonth: (month: string, closed: boolean, rate: number) => { requests.push(['close', month, closed, rate]); return of({ month, closed, usdToPen: rate }); },
    } },
  ], Injector.NULL);
  const previousConfirm = globalThis.confirm;
  globalThis.confirm = () => true;
  try {
    const view = runInInjectionContext(injector, () => new MonthView());
    view.setRate(0); view.saveRate(); view.closeMonth();
    assert.equal(requests.length, 0);
    assert.match(view.message!, /tipo de cambio/);
    view.setRate(3.75); view.saveRate();
    view.setRate(3.8); view.closeMonth();
    assert.deepEqual(requests, [['save', current, 3.75], ['close', current, true, 3.8]]);
  } finally { globalThis.confirm = previousConfirm; injector.destroy(); }
});

test('edits a row in place, validates and preserves it when saving fails', () => {
  const current = monthKey(new Date());
  const expense: Expense = { id: 'one', spentOn: `${current}-01`, amount: 10, currency: 'USD',
    categoryId: null, importance: null, description: 'Compra' };
  let response = new Subject<Expense>();
  const requests: { id: string; data: unknown }[] = [];
  const injector = createEnvironmentInjector([
    { provide: ActivatedRoute, useValue: { snapshot: { data: { page: 'gastos' } } } },
    { provide: FinanceApi, useValue: {
      expenses: () => of([expense]), incomes: () => of([]), categories: () => of([]), goals: () => of([]), cashbacks: () => of([]),
      expenseMonth: (month: string) => of({ month, closed: false }),
      updateExpense: (id: string, data: unknown) => { requests.push({ id, data }); return response; },
    } },
  ], Injector.NULL);
  const view = runInInjectionContext(injector, () => new MonthView());
  view.edit(expense);
  view.setAmount(0); view.save();
  assert.equal(requests.length, 0);
  assert.match(view.editError, /monto positivo/);
  view.setAmount(12.5); view.save(); view.cancel();
  assert.equal(view.isBusy, true);
  assert.equal(view.draft?.draft.amount, 12.5);
  assert.deepEqual(requests[0], { id: 'one', data: { spentOn: `${current}-01`, amount: 12.5, currency: 'USD',
    categoryId: null, importance: null, description: 'Compra', clearImportance: true } });
  response.error(new Error('Mes cerrado'));
  assert.equal(view.editError, 'Mes cerrado');
  assert.equal(view.draft?.draft.amount, 12.5);
  response = new Subject<Expense>();
  view.save(); response.next(expense);
  assert.equal(view.draft, null);
  assert.equal(view.isBusy, false);
  injector.destroy();
});
