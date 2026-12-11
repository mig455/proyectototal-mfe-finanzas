import '@angular/compiler';
import { HttpClient, HttpParams } from '@angular/common/http';
import { createEnvironmentInjector, Injector } from '@angular/core';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { firstValueFrom, of, throwError } from 'rxjs';
import { FinanceApi } from '../src/app/finance-api';
import { SpaceContext } from '../src/app/space-context';

type Request = { method: string; url: string; body?: unknown; params?: HttpParams };
function setup() {
  const requests: Request[] = [];
  const http = {
    get: (url: string, options?: { params?: HttpParams }) => {
      requests.push({ method: 'GET', url, params: options?.params });
      return of(url.endsWith('/savings-goals') ? [] : options?.params?.get('offset') === '0' ? Array.from({ length: 100 }, (_, id) => ({ id })) : []);
    },
    post: (url: string, body: unknown) => { requests.push({ method: 'POST', url, body }); return of({}); },
    put: (url: string, body: unknown) => { requests.push({ method: 'PUT', url, body }); return of({}); },
    delete: (url: string) => { requests.push({ method: 'DELETE', url }); return of(null); },
  };
  Object.assign(globalThis, { window: { __APP_CONFIG__: { apiUrl: 'https://api.example.test/' } } });
  const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: http }, FinanceApi], Injector.NULL);
  return { requests, api: injector.get(FinanceApi), injector };
}
test('paginates finance data and uses encoded paths and correct payloads', async () => {
  const { requests, api, injector } = setup();
  assert.equal((await firstValueFrom(api.expenses())).length, 100);
  assert.equal(requests[0].params?.toString(), 'limit=100&offset=0');
  assert.equal(requests[1].params?.toString(), 'limit=100&offset=100');
  await firstValueFrom(api.goal(20));
  await firstValueFrom(api.saveCategory('incomes', 'a/b', 'Salario', '#123456'));
  await firstValueFrom(api.saveIncome(null, { categoryId: null, amount: 12.5, receivedOn: '2026-01-01', description: 'Sueldo' }));
  await firstValueFrom(api.createExpense({ categoryId: 'food', amount: 25.5, currency: 'PEN', spentOn: '2026-01-02', description: 'Almuerzo', importance: 4 }));
  const batch = [{ categoryId: null, amount: 4, currency: 'PEN' as const, spentOn: '2026-01-02', description: 'Compra', importance: null }];
  await firstValueFrom(api.createExpenseBatch(batch));
  await firstValueFrom(api.redeemCashback('a/b', 'spend', { amount: 5, date: '2026-01-02', categoryId: null,
    grossAmount: 20, description: 'Compra', importance: 5 }));
  assert.deepEqual(requests.slice(2).map(item => [item.method, item.url]), [
    ['PUT', 'https://api.example.test/finance/savings-goals'],
    ['PUT', 'https://api.example.test/incomes/categories/a%2Fb'],
    ['POST', 'https://api.example.test/incomes'],
    ['POST', 'https://api.example.test/expenses'],
    ['POST', 'https://api.example.test/expenses/batch'],
    ['POST', 'https://api.example.test/finance/cashbacks/a%2Fb/spend'],
  ]);
  assert.deepEqual(requests[2].body, { savingsPercent: 20 });
  assert.deepEqual(requests[3].body, { name: 'Salario', color: '#123456' });
  assert.deepEqual(requests[5].body, { categoryId: 'food', amount: 25.5, currency: 'PEN', spentOn: '2026-01-02', description: 'Almuerzo', importance: 4 });
  assert.deepEqual(requests[6].body, { expenses: batch });
  assert.deepEqual(requests[7].body, { amount: 5, date: '2026-01-02', categoryId: null,
    grossAmount: 20, description: 'Compra', importance: 5 });
  injector.destroy();
});
test('sends the active space header on data calls but not on space calls', async () => {
  const seen: Array<[string, string | null]> = [];
  const record = (url: string, options?: { headers?: { get(name: string): string | null } }) => { seen.push([url, options?.headers?.get('X-Finance-Space') ?? null]); return of([]); };
  const http = { get: record, post: (url: string, _b: unknown, o?: never) => record(url, o), delete: (url: string, o?: never) => record(url, o), put: (url: string, _b: unknown, o?: never) => record(url, o) };
  Object.assign(globalThis, { window: { __APP_CONFIG__: { apiUrl: 'https://api.example.test/' } }, localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } });
  const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: http }, SpaceContext, FinanceApi], Injector.NULL);
  const api = injector.get(FinanceApi);
  injector.get(SpaceContext).select('space-1');
  await firstValueFrom(api.cashbacks());
  await firstValueFrom(api.spaces());
  assert.deepEqual(seen[0][1], 'space-1');
  assert.deepEqual(seen[seen.length - 1], ['https://api.example.test/finance/spaces', null]);
  injector.destroy();
});
test('propagates API errors', async () => {
  Object.assign(globalThis, { window: {} });
  const error = new Error('offline');
  const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: { get: () => throwError(() => error) } }, FinanceApi], Injector.NULL);
  await assert.rejects(firstValueFrom(injector.get(FinanceApi).cashbacks()), /offline/);
  injector.destroy();
});
