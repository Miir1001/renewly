import { describe, expect, it } from '@jest/globals';

import { convertedCurrencies, convertMinor, isStale, needsRefresh, parseApiRates, parseTableRates, type Rates, toReporting, toReportingAmounts } from './fx';
import type { Subscription } from './types';

const RATES: Rates = { perUsd: { USD: 1, EUR: 0.8, UZS: 12500, JPY: 150 }, date: '2027-01-15', fetchedAt: '2027-01-15T06:00:00.000Z' };

const sub = (id: string, over: Partial<Subscription>): Subscription => ({
  id,
  name: id,
  category: 'entertainment',
  amountMinor: 1000,
  currency: 'USD',
  cycle: { unit: 'month', count: 1 },
  nextDate: '2027-01-20',
  anchorDay: 20,
  status: 'active',
  isTrial: false,
  reminderOffsets: [],
  priceHistory: [],
  payments: [],
  createdAt: '',
  updatedAt: '',
  ...over,
});

describe('convertMinor', () => {
  it('converts through USD and respects each currency’s decimals', () => {
    expect(convertMinor(1000, 'EUR', 'USD', RATES)).toBe(1250); // €10 → $12.50
    expect(convertMinor(12_500_000, 'UZS', 'USD', RATES)).toBe(1000); // 125,000 soʻm → $10
    expect(convertMinor(1000, 'USD', 'JPY', RATES)).toBe(1500); // $10 → ¥1500 (no decimals)
    expect(convertMinor(1500, 'JPY', 'EUR', RATES)).toBe(800); // ¥1500 → €8
  });

  it('never guesses a missing rate', () => {
    expect(convertMinor(1000, 'RUB', 'USD', RATES)).toBeNull();
    expect(convertMinor(1000, 'EUR', 'USD', null)).toBeNull();
    expect(convertMinor(1000, 'USD', 'USD', null)).toBe(1000);
  });
});

describe('toReporting', () => {
  const subs = [
    sub('netflix', {}),
    sub('yandex', { currency: 'UZS', amountMinor: 3_750_000, payments: [{ date: '2027-01-01', amountMinor: 3_750_000, currency: 'UZS', status: 'confirmed' }] }),
    sub('kinopoisk', { currency: 'RUB', amountMinor: 29900 }),
  ];

  it('converts what it can into the reporting currency and keeps the original', () => {
    const [n, y, k] = toReporting(subs, 'USD', RATES);
    expect(n).toBe(subs[0]);
    expect([y.amountMinor, y.currency, y.originalCurrency, y.originalAmountMinor]).toEqual([300, 'USD', 'UZS', 3_750_000]);
    expect(y.payments[0]).toEqual({ date: '2027-01-01', amountMinor: 300, currency: 'USD', status: 'confirmed' });
    expect(k).toBe(subs[2]);
  });

  it('names the converted currencies', () => {
    expect(convertedCurrencies(toReporting(subs, 'EUR', RATES))).toEqual(['USD', 'UZS']);
  });
});

describe('rates', () => {
  it('reads the rates service', () => {
    const r = parseApiRates(
      { result: 'success', base_code: 'USD', time_last_update_unix: 1_799_971_200, rates: { USD: 1, EUR: 0.92, UZS: 12650.5, bad: 3, XXX: -1 } },
      new Date('2027-01-15T08:00:00Z'),
    );
    expect(r).toEqual({ perUsd: { USD: 1, EUR: 0.92, UZS: 12650.5 }, date: '2027-01-15', fetchedAt: '2027-01-15T08:00:00.000Z' });
    expect(parseApiRates({ result: 'error' }, new Date())).toBeNull();
    expect(parseApiRates({ result: 'success', base_code: 'EUR', rates: { USD: 1.1 } }, new Date())).toBeNull();
  });

  it('reads the exchange_rates table', () => {
    const rows = [
      { currency: 'USD', per_usd: 1, rates_date: '2027-01-15' },
      { currency: 'UZS', per_usd: '12650.5', rates_date: '2027-01-15' },
    ];
    expect(parseTableRates(rows, new Date('2027-01-15T08:00:00Z'))?.perUsd).toEqual({ USD: 1, UZS: 12650.5 });
    expect(parseTableRates([], new Date())).toBeNull();
  });

  it('refreshes twice a day and calls rates older than 3 days stale', () => {
    expect(needsRefresh(null, new Date())).toBe(true);
    expect(needsRefresh(RATES, new Date('2027-01-15T17:00:00Z'))).toBe(false);
    expect(needsRefresh(RATES, new Date('2027-01-15T19:00:00Z'))).toBe(true);
    expect(isStale(RATES, '2027-01-18')).toBe(false);
    expect(isStale(RATES, '2027-01-19')).toBe(true);
  });
});

describe('toReportingAmounts', () => {
  it('folds convertible amounts into the reporting currency', () => {
    const r = toReportingAmounts(
      [
        { amountMinor: 1000, currency: 'USD' },
        { amountMinor: 1000, currency: 'EUR' },
        { amountMinor: 500, currency: 'RUB' },
      ],
      'USD',
      RATES,
    );
    expect(r).toEqual({
      approx: true,
      items: [
        { amountMinor: 1000, currency: 'USD' },
        { amountMinor: 1250, currency: 'USD' },
        { amountMinor: 500, currency: 'RUB' },
      ],
    });
  });
});
