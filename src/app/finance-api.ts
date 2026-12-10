import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, reduce } from 'rxjs';
import { Cashback, Category, Expense, ExpenseMonth, Goal, Income, MonthRate } from './finance-data';

export interface ExpenseInput { categoryId: string | null; amount: number; currency: 'PEN' | 'USD'; spentOn: string; description: string; importance: number | null; clearImportance?: boolean; }

function allPages<T>(load: (offset: number) => Observable<T[]>): Observable<T[]> {
  return load(0).pipe(expand((page, index) => page.length === 100 ? load((index + 1) * 100) : EMPTY),
    reduce((all, page) => all.concat(page), [] as T[]));
}
@Injectable()
export class FinanceApi {
  private readonly http = inject(HttpClient);
  private readonly base = ((window as Window & { __APP_CONFIG__?: { apiUrl?: string } }).__APP_CONFIG__?.apiUrl ?? 'http://localhost:8080').replace(/\/+$/, '');
  private path(path: string, id?: string): string { return `${this.base}/${path}${id ? '/' + encodeURIComponent(id) : ''}`; }
  private list<T>(path: string): Observable<T[]> {
    return allPages(offset => this.http.get<T[]>(this.path(path), { params: new HttpParams().set('limit', 100).set('offset', offset) }));
  }
  expenses() { return this.list<Expense>('expenses'); }
  incomes() { return this.list<Income>('incomes'); }
  categories(kind: 'expenses' | 'incomes') { return this.list<Category>(`${kind}/categories`); }
  goals() { return this.http.get<Goal[]>(this.path('finance/savings-goals')); }
  cashbacks() { return this.list<Cashback>('finance/cashbacks'); }
  goal(savingsPercent: number) { return this.http.put<Goal>(this.path('finance/savings-goals'), { savingsPercent }); }
  saveCategory(kind: 'expenses' | 'incomes', id: string | null, name: string, color: string | null) {
    const path = this.path(`${kind}/categories`, id ?? undefined);
    return id ? this.http.put<Category>(path, { name, color }) : this.http.post<Category>(path, { name, color });
  }
  deleteCategory(kind: 'expenses' | 'incomes', id: string) { return this.http.delete<void>(this.path(`${kind}/categories`, id)); }
  createExpense(input: { categoryId: string | null; amount: number; currency: 'PEN'; spentOn: string; description: string; importance: number | null }) {
    return this.http.post<Expense>(this.path('expenses'), input);
  }
  createExpenseBatch(expenses: ExpenseInput[]) {
    return this.http.post<Expense[]>(this.path('expenses/batch'), { expenses });
  }
  updateExpense(id: string, expense: ExpenseInput) { return this.http.put<Expense>(this.path('expenses', id), expense); }
  deleteExpense(id: string) { return this.http.delete<void>(this.path('expenses', id)); }
  expenseMonth(month: string) { return this.http.get<ExpenseMonth>(this.path(`finance/expense-months/${encodeURIComponent(month)}`)); }
  setExpenseMonth(month: string, closed: boolean, usdToPen?: number) { return this.http.put<ExpenseMonth>(this.path(`finance/expense-months/${encodeURIComponent(month)}/${closed ? 'close' : 'reopen'}`), usdToPen == null ? {} : { usdToPen }); }
  monthRates() { return this.http.get<MonthRate[]>(this.path('finance/expense-month-rates')); }
  setMonthRate(month: string, usdToPen: number) { return this.http.put<ExpenseMonth>(this.path(`finance/expense-months/${encodeURIComponent(month)}/rate`), { usdToPen }); }
  saveIncome(id: string | null, input: { categoryId: string | null; amount: number; receivedOn: string; description: string }) {
    return id ? this.http.put<Income>(this.path('incomes', id), input) : this.http.post<Income>(this.path('incomes'), input);
  }
  deleteIncome(id: string) { return this.http.delete<void>(this.path('incomes', id)); }
  createCashback(input: { description: string; earnedOn: string; amount: number }) {
    return this.http.post<Cashback>(this.path('finance/cashbacks'), input);
  }
  redeemCashback(id: string, kind: 'spend' | 'receive', input: {
    amount: number; date: string; categoryId: string | null; grossAmount: number | null; description: string; importance: number | null;
  }) {
    return this.http.post<Cashback>(`${this.path('finance/cashbacks', id)}/${kind}`, input);
  }
}
