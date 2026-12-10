import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { fetchMarketRate } from '../src/app/exchange-rate';

test('rejects invalid exchange API responses and caches a valid anonymous quote', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async (_url, options) => {
      calls++;
      assert.equal(options?.credentials, 'omit');
      return new Response(JSON.stringify({ result: 'success', base_code: 'USD', rates: { PEN: 0 }, time_last_update_utc: '2026-01-01' }));
    };
    await assert.rejects(fetchMarketRate(new AbortController().signal), /inválido/);
    globalThis.fetch = async () => {
      calls++;
      return new Response(JSON.stringify({ result: 'success', base_code: 'USD', rates: { PEN: 3.7123456 }, time_last_update_utc: '2026-01-01' }));
    };
    assert.equal((await fetchMarketRate(new AbortController().signal)).usdToPen, 3.712346);
    assert.equal((await fetchMarketRate(new AbortController().signal)).usdToPen, 3.712346);
    assert.equal(calls, 2);
  } finally { globalThis.fetch = original; }
});
