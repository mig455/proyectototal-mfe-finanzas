import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { budget, calculateConvertedReport, calculateReport, goalForMonth, monthKey, monthRange, rankedCategories } from '../src/app/finance-data';

test('converts each USD expense using its month rate and exposes unavailable estimates', () => {
  const base = { categoryId: 'food', importance: 2, description: null };
  const expenses = [
    { ...base, id: '1', amount: 10, currency: 'PEN', spentOn: '2026-01-01' },
    { ...base, id: '2', amount: 2, currency: 'USD', spentOn: '2026-01-02' },
    { ...base, id: '3', amount: 3, currency: 'USD', spentOn: '2026-02-02' },
    { ...base, id: '4', amount: 9, currency: 'EUR', spentOn: '2026-02-03' },
  ];
  const incomes = [{ id: 'i', categoryId: null, amount: 100, receivedOn: '2026-01-01', description: null }];
  const rates = new Map([['2026-01', 3.5]]);
  const result = calculateConvertedReport(expenses, incomes, '2026-01-01', '2026-02-28', rates, 4);
  assert.equal(result.native.expense, 10);
  assert.equal(result.usdTotal, 5);
  assert.equal(result.combined?.expense, 29);
  assert.equal(result.combined?.balance, 71);
  assert.deepEqual(result.combined?.byCategory, [{ id: 'food', amount: 29 }]);
  assert.deepEqual(result.estimatedMonths, ['2026-02']);
  assert.deepEqual(result.ratesUsed, [{ month: '2026-01', rate: 3.5, estimated: false }, { month: '2026-02', rate: 4, estimated: true }]);
  assert.deepEqual(result.ignoredCurrencies, ['EUR']);
  const unavailable = calculateConvertedReport(expenses, incomes, '2026-01-01', '2026-02-28', rates, null);
  assert.equal(unavailable.combined, null);
  assert.deepEqual(unavailable.missingMonths, ['2026-02']);
  assert.equal(calculateConvertedReport(expenses, incomes, '2026-01-01', '2026-01-31', rates, null).combined?.expense, 17);
});

test('reports sum cents, dates, categories and importance while excluding foreign currencies', () => {
  const expenses = [
    { id: '1', categoryId: 'food', amount: .1, currency: 'PEN', spentOn: '2026-02-01', importance: 5, description: null },
    { id: '2', categoryId: 'food', amount: .2, currency: 'PEN', spentOn: '2026-02-28', importance: null, description: null },
    { id: '3', categoryId: null, amount: 100, currency: 'USD', spentOn: '2026-02-02', importance: 1, description: null },
    { id: '4', categoryId: null, amount: 1, currency: 'PEN', spentOn: '2026-03-01', importance: 2, description: null },
  ];
  const incomes = [
    { id: 'a', categoryId: 'salary', amount: 100, receivedOn: '2026-02-15', description: null },
    { id: 'b', categoryId: null, amount: .01, receivedOn: '2026-02-28', description: null },
  ];
  const result = calculateReport(expenses, incomes, '2026-02-01', '2026-02-28');
  assert.equal(result.expense, .3);
  assert.equal(result.income, 100.01);
  assert.equal(result.balance, 99.71);
  assert.deepEqual(result.byCategory, [{ id: 'food', amount: .3 }]);
  assert.deepEqual(result.incomeByCategory, [{ id: 'salary', amount: 100 }, { id: '', amount: .01 }]);
  assert.deepEqual(result.byImportance, [{ label: 'Nivel 5', amount: .1 }, { label: 'Sin clasificar', amount: .2 }]);
  assert.deepEqual(result.ignoredCurrencies, ['USD']);
  assert.throws(() => calculateReport(expenses, incomes, '2026-03-01', '2026-02-01'));
});

test('monthly goals preserve previous settings and budget handles exact thresholds and zero', () => {
  const goals = [{ effectiveMonth: '2026-01-01', savingsPercent: 20 }, { effectiveMonth: '2026-03-01', savingsPercent: 30 }];
  assert.equal(goalForMonth(goals, '2025-12'), undefined);
  assert.equal(goalForMonth(goals, '2026-02')?.savingsPercent, 20);
  assert.equal(goalForMonth(goals, '2026-03')?.savingsPercent, 30);
  assert.deepEqual(budget(1000, 639.99, 20), { limit: 800, status: 'normal' });
  assert.deepEqual(budget(1000, 640, 20), { limit: 800, status: 'proximo' });
  assert.deepEqual(budget(1000, 800, 20), { limit: 800, status: 'proximo' });
  assert.deepEqual(budget(1000, 800.01, 20), { limit: 800, status: 'superado' });
  assert.equal(budget(0, 0, 20).status, 'sin-base');
  assert.equal(budget(0, 1, 20).status, 'superado');
  assert.equal(budget(1, 0, undefined).status, 'sin-meta');
});

test('uses Peru calendar month and leap year boundaries', () => {
  assert.equal(monthKey(new Date('2027-01-01T04:30:00Z')), '2026-12');
  assert.deepEqual(monthRange('2024-02'), { from: '2024-02-01', to: '2024-02-29' });
  assert.throws(() => monthRange('2024-13'));
});

test('ranks categories by active expense count across months with alphabetical ties', () => {
  const categories = [{ id: 'b', name: 'Bus', color: null }, { id: 'a', name: 'Almuerzo', color: null }, { id: 't', name: 'Taxi', color: null }];
  const base = { amount: 10, currency: 'PEN', spentOn: '2025-01-01', importance: null, description: null };
  const expenses = [{ ...base, id: '1', categoryId: 't' }, { ...base, id: '2', categoryId: 't' }, { ...base, id: '3', categoryId: 'b' }];
  assert.deepEqual(rankedCategories(categories, expenses).map(item => item.id), ['t', 'b', 'a']);
  assert.deepEqual(rankedCategories(categories, expenses.slice(1)).map(item => item.id), ['b', 't', 'a']);
  assert.deepEqual(rankedCategories(categories, []).map(item => item.id), ['a', 'b', 't']);
});
