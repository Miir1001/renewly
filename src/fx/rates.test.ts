import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { fetchRates, loadCachedRates, RATES_URL } from './rates';

const store: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (k: string) => Promise.resolve(store[k] ?? null),
    setItem: (k: string, v: string) => {
      store[k] = v;
      return Promise.resolve();
    },
  },
}));
// A build without Supabase: rates come straight from the rates service.
jest.mock('../sync/supabase', () => ({ supabase: null }));

const NOW = new Date('2027-01-15T08:00:00Z');
const answer = { result: 'success', base_code: 'USD', time_last_update_unix: 1_799_971_200, rates: { USD: 1, EUR: 0.92, UZS: 12650.5 } };
const fetchOk = (body: unknown, ok = true) => jest.fn(async (_url: string) => ({ ok, json: async () => body }) as unknown as Response);

describe('fetchRates', () => {
  beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
  });

  it('fetches from the rates service and keeps a copy on the device', async () => {
    const f = fetchOk(answer);
    const rates = await fetchRates(NOW, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledWith(RATES_URL);
    expect(rates?.perUsd.UZS).toBe(12650.5);
    expect(await loadCachedRates()).toEqual(rates);
  });

  it('returns null offline and leaves the device copy alone', async () => {
    const offline = jest.fn(async () => {
      throw new Error('offline');
    });
    expect(await fetchRates(NOW, offline as unknown as typeof fetch)).toBeNull();
    expect(await fetchRates(NOW, fetchOk({}, false) as unknown as typeof fetch)).toBeNull();
    expect(await loadCachedRates()).toBeNull();
  });
});
