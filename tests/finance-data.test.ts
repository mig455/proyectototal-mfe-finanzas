import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { budget, calculateReport, goalForMonth, monthKey, monthRange } from '../src/app/finance-data';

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
