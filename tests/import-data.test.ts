import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ImportRow, parseAmount, parseDate, possibleDuplicate } from '../src/app/import-data';
import { Expense } from '../src/app/finance-data';

test('parses explicit dates and rejects impossible or ambiguous dates', () => {
  assert.equal(parseDate('05/12/2026', 'DMY'), '2026-12-05');
  assert.equal(parseDate('05/12/2026', 'MDY'), '2026-05-12');
  assert.equal(parseDate('2026-02-29', 'DMY'), '');
  assert.equal(parseDate('2024-02-29', 'DMY'), '2024-02-29');
  assert.equal(parseDate('01/01/26', 'DMY'), '');
  assert.equal(parseDate('05/12/2026 14:25:30', 'DMY'), '2026-12-05');
  assert.equal(parseDate('05/12/2026 2:25 p. m.', 'DMY'), '2026-12-05');
  assert.equal(parseDate('05/12/2026 2:25 PM', 'DMY'), '2026-12-05');
  assert.equal(parseDate('2026-12-05T23:59:59.123-05:00', 'DMY'), '2026-12-05');
  assert.equal(parseDate('05/12/2026 25:00', 'DMY'), '');
  assert.equal(parseDate('05/12/2026 algo', 'DMY'), '');
});
test('parses amounts with explicit decimal format and rejects invalid precision', () => {
  assert.equal(parseAmount('S/ 1,234.50', '.'), 1234.5);
  assert.equal(parseAmount('USD 12.50', '.'), 12.5);
  assert.equal(parseAmount('(1.234,50)', ','), 1234.5);
  assert.equal(parseAmount('-2.50', '.'), 2.5);
  assert.equal(parseAmount('2.500', '.'), null);
  assert.equal(parseAmount('0', '.'), null);
  assert.equal(parseAmount('1,2', '.'), null);
});
test('marks possible duplicates in saved PEN expenses and selected import rows', () => {
  const row: ImportRow = { selected: true, currency: 'PEN', date: '2026-01-03', amount: 25.5, description: ' Café ', categoryId: '', importance: null, source: [] };
  const expense: Expense = { id: '1', spentOn: row.date, amount: 25.5, description: 'café', currency: 'PEN', categoryId: null, importance: null };
  assert.equal(possibleDuplicate(row, [expense], [row]), true);
  assert.equal(possibleDuplicate(row, [{ ...expense, currency: 'USD' }], [row]), false);
  assert.equal(possibleDuplicate(row, [], [row, { ...row }]), true);
  assert.equal(possibleDuplicate(row, [], [row, { ...row, selected: false }]), false);
  assert.equal(possibleDuplicate(row, [], [row, { ...row, currency: 'USD' }]), false);
  assert.equal(possibleDuplicate({ ...row, currency: 'USD' }, [{ ...expense, currency: 'USD' }], []), true);
});
