import { assertEquals } from 'jsr:@std/assert@1';

import { handleRefreshRates, type RateRow, rowsFromService } from './rates.ts';

const CODES = ['USD', 'EUR', 'GBP', 'UZS', 'RUB', 'KZT', 'TRY', 'AED', 'INR', 'JPY', 'KRW', 'CAD', 'AUD', 'CHF', 'PLN', 'BRL', 'CNY', 'SEK', 'NOK', 'DKK'];
const ANSWER = {
  result: 'success',
  base_code: 'USD',
  time_last_update_unix: 1_799_971_200, // 2027-01-15
  rates: { ...Object.fromEntries(CODES.map((c, i) => [c, i + 1])), UZS: 12650.5, bad: 2, XYZ: -1 },
};

function deps(over: Partial<Parameters<typeof handleRefreshRates>[1]> = {}) {
  const saved: RateRow[][] = [];
  return {
    saved,
    deps: {
      secret: 's3cret',
      fetchRates: () => Promise.resolve(ANSWER as unknown),
      saveRates: (rows: RateRow[]) => {
        saved.push(rows);
        return Promise.resolve();
      },
      ...over,
    },
  };
}

const post = (auth?: string) => new Request('http://x/refresh-rates', { method: 'POST', headers: auth ? { Authorization: auth } : {} });

Deno.test('rowsFromService keeps valid ISO codes, with USD at 1', () => {
  const rows = rowsFromService(ANSWER)!;
  assertEquals(rows.length, 20);
  assertEquals(rows.find((r) => r.currency === 'USD'), { currency: 'USD', per_usd: 1, rates_date: '2027-01-15' });
  assertEquals(rows.find((r) => r.currency === 'UZS')?.per_usd, 12650.5);
  assertEquals(rowsFromService({ ...ANSWER, base_code: 'EUR' }), null);
  assertEquals(rowsFromService({ ...ANSWER, rates: { USD: 1, EUR: 0.9 } }), null);
  assertEquals(rowsFromService({ result: 'error' }), null);
});

Deno.test('refresh-rates saves the table for the scheduled job', async () => {
  const { deps: d, saved } = deps();
  const res = await handleRefreshRates(post('Bearer s3cret'), d);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { saved: 20, date: '2027-01-15' });
  assertEquals(saved.length, 1);
});

Deno.test('refresh-rates refuses anyone without the secret', async () => {
  const { deps: d, saved } = deps();
  assertEquals((await handleRefreshRates(post(), d)).status, 401);
  assertEquals((await handleRefreshRates(post('Bearer nope'), d)).status, 401);
  assertEquals((await handleRefreshRates(post('Bearer undefined'), deps({ secret: undefined }).deps)).status, 401);
  assertEquals(saved.length, 0);
});

Deno.test('refresh-rates keeps yesterday’s rates when the service fails', async () => {
  const down = deps({ fetchRates: () => Promise.reject(new Error('down')) });
  assertEquals((await handleRefreshRates(post('Bearer s3cret'), down.deps)).status, 502);
  const broken = deps({ fetchRates: () => Promise.resolve({ result: 'error' }) });
  assertEquals((await handleRefreshRates(post('Bearer s3cret'), broken.deps)).status, 502);
  assertEquals([...down.saved, ...broken.saved].length, 0);
});
