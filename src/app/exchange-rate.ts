export interface MarketRate { usdToPen: number; updated: string; }
let cached: { value: MarketRate; expires: number } | null = null;

export async function fetchMarketRate(signal: AbortSignal): Promise<MarketRate> {
  if (cached && cached.expires > Date.now()) return cached.value;
  const response = await fetch('https://open.er-api.com/v6/latest/USD', { signal, credentials: 'omit' });
  if (!response.ok) throw new Error('No se pudo consultar el tipo de cambio.');
  const data: unknown = await response.json();
  if (typeof data !== 'object' || data === null || !('result' in data) || data.result !== 'success'
    || !('base_code' in data) || data.base_code !== 'USD' || !('rates' in data)
    || typeof data.rates !== 'object' || data.rates === null || !('PEN' in data.rates)
    || typeof data.rates.PEN !== 'number' || !Number.isFinite(data.rates.PEN) || data.rates.PEN <= 0
    || !('time_last_update_utc' in data) || typeof data.time_last_update_utc !== 'string'
    || Number.isNaN(Date.parse(data.time_last_update_utc))) throw new Error('La API devolvió un tipo de cambio inválido.');
  const value = { usdToPen: Math.round(data.rates.PEN * 1_000_000) / 1_000_000, updated: data.time_last_update_utc };
  cached = { value, expires: Date.now() + 60 * 60 * 1000 };
  return value;
}
