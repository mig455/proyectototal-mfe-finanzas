import { Expense } from './finance-data';

export interface ImportTable { name: string; rows: string[][]; numericCells?: boolean[][]; }
export interface ImportRow {
  selected: boolean;
  date: string;
  amount: number | null;
  description: string;
  categoryId: string;
  importance: number | null;
  source: string[];
  sourceRow?: number;
}

export function parseDate(value: string, format: 'DMY' | 'MDY'): string {
  const text = value.trim();
  const match = /^(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4})$/.exec(text);
  if (!match) return '';
  const iso = match[1].length === 4;
  const year = Number(iso ? match[1] : match[3]);
  const month = Number(iso ? match[2] : format === 'DMY' ? match[2] : match[1]);
  const day = Number(iso ? match[3] : format === 'DMY' ? match[1] : match[2]);
  if (year < 1000 || year > 9999) return '';
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseAmount(value: string, decimal: '.' | ','): number | null {
  const text = value.trim().replace(/^(S\/|\$|PEN)\s*/i, '').replace(/\s/g, '');
  const negative = /^\(.*\)$/.test(text);
  const clean = negative ? text.slice(1, -1) : text;
  const regex = decimal === '.' ? /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/
    : /^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/;
  if (!regex.test(clean)) return null;
  const normalized = decimal === '.' ? clean.replace(/,/g, '') : clean.replace(/\./g, '').replace(',', '.');
  const amount = Math.abs(Number(normalized));
  return Number.isFinite(amount) && amount > 0 && amount <= 9999999999.99 ? amount : null;
}

export function possibleDuplicate(row: ImportRow, expenses: readonly Expense[], rows: readonly ImportRow[]): boolean {
  if (!row.date || row.amount == null || !row.description.trim()) return false;
  const description = row.description.trim().toLocaleLowerCase();
  const same = (date: string, amount: number, text: string | null) => date === row.date
    && Math.round(amount * 100) === Math.round(row.amount! * 100)
    && (text ?? '').trim().toLocaleLowerCase() === description;
  return expenses.some(expense => expense.currency.trim().toUpperCase() === 'PEN'
    && same(expense.spentOn, expense.amount, expense.description))
    || rows.some(other => other !== row && other.selected && other.amount != null
      && same(other.date, other.amount, other.description));
}
