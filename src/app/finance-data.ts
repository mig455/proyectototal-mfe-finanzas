export interface Category { id: string; name: string; color: string | null; }
export interface Expense { id: string; categoryId: string | null; amount: number; currency: string; spentOn: string; importance: number | null; description: string | null; }
export interface Income { id: string; categoryId: string | null; amount: number; receivedOn: string; description: string | null; }
export interface Goal { effectiveMonth: string; savingsPercent: number; }
export interface Cashback { id: string; description: string; earnedOn: string; amount: number; remaining: number; }

const cents = (value: number): number => Math.round(value * 100);
const soles = (value: number): number => value / 100;
export function monthKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit' }).formatToParts(date);
  return `${parts.find(part => part.type === 'year')?.value}-${parts.find(part => part.type === 'month')?.value}`;
}
export function monthRange(month: string): { from: string; to: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Indica un mes válido.');
  const [year, value] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, value, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}
export function goalForMonth(goals: readonly Goal[], month: string): Goal | undefined {
  const date = `${month}-01`;
  return goals.filter(goal => goal.effectiveMonth <= date).slice().sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth))[0];
}
export function calculateReport(expenses: readonly Expense[], incomes: readonly Income[], from: string, to: string) {
  if (!from || !to || from > to) throw new Error('Selecciona un rango de fechas válido.');
  const filtered = expenses.filter(item => item.spentOn >= from && item.spentOn <= to);
  const pen = filtered.filter(item => item.currency.trim().toUpperCase() === 'PEN');
  const filteredIncomes = incomes.filter(item => item.receivedOn >= from && item.receivedOn <= to);
  const revenue = filteredIncomes.reduce((sum, item) => sum + cents(item.amount), 0);
  const spending = pen.reduce((sum, item) => sum + cents(item.amount), 0);
  const groups = new Map<string, number>();
  const importance = new Map<string, number>();
  const incomeGroups = new Map<string, number>();
  for (const item of filteredIncomes) {
    const key = item.categoryId ?? '';
    incomeGroups.set(key, (incomeGroups.get(key) ?? 0) + cents(item.amount));
  }
  for (const item of pen) {
    const key = item.categoryId ?? '';
    groups.set(key, (groups.get(key) ?? 0) + cents(item.amount));
    const level = item.importance == null ? 'Sin clasificar' : `Nivel ${item.importance}`;
    importance.set(level, (importance.get(level) ?? 0) + cents(item.amount));
  }
  return { income: soles(revenue), expense: soles(spending), balance: soles(revenue - spending),
    byCategory: [...groups].map(([id, value]) => ({ id, amount: soles(value) })).sort((a, b) => b.amount - a.amount),
    incomeByCategory: [...incomeGroups].map(([id, value]) => ({ id, amount: soles(value) })).sort((a, b) => b.amount - a.amount),
    byImportance: [...importance].map(([label, value]) => ({ label, amount: soles(value) })),
    ignoredCurrencies: [...new Set(filtered.filter(item => item.currency.trim().toUpperCase() !== 'PEN').map(item => item.currency))] };
}
export function budget(income: number, expense: number, savingsPercent: number | undefined) {
  if (savingsPercent === undefined) return { limit: null, status: 'sin-meta' as const };
  const limitCents = Math.round(cents(income) * (100 - savingsPercent) / 100);
  const spent = cents(expense);
  const status = spent > limitCents ? 'superado' : limitCents === 0 ? 'sin-base' : spent >= limitCents * .8 ? 'proximo' : 'normal';
  return { limit: soles(limitCents), status };
}
