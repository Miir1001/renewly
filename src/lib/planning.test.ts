import { describe, expect, it } from '@jest/globals';

import { forecastByCategory, whatIf } from './planning';
import type { Subscription } from './types';

const base = {
  serviceId: undefined,
  isTrial: false,
  reminderOffsets: [],
  priceHistory: [],
  payments: [],
  createdAt: '2027-01-01T00:00:00Z',
  updatedAt: '2027-01-01T00:00:00Z',
};
const sub = (id: string, over: Partial<Subscription>): Subscription => ({
  ...base,
  id,
  name: id,
  category: 'entertainment',
  amountMinor: 1000,
  currency: 'USD',
  cycle: { unit: 'month', count: 1 },
  nextDate: '2027-01-20',
  anchorDay: 20,
  status: 'active',
  ...over,
});

const subs = [
  sub('netflix', { amountMinor: 1549 }),
  sub('chatgpt', { category: 'ai', amountMinor: 2000 }),
  sub('icloud', { category: 'cloud', amountMinor: 11988, cycle: { unit: 'year', count: 1 }, nextDate: '2027-06-01', anchorDay: 1 }),
  sub('yandex', { currency: 'RUB', amountMinor: 29900 }),
  sub('paused', { status: 'paused', amountMinor: 5000 }),
];

describe('forecastByCategory', () => {
  it('adds up every scheduled charge in the next 12 months per category', () => {
    const f = forecastByCategory(subs, 'USD', '2027-01-15', 12);
    expect(f.rows.map((r) => [r.category.id, r.amount])).toEqual([
      ['ai', 24000],
      ['entertainment', 18588],
      ['cloud', 11988],
    ]);
    expect(f.total).toBe(54576);
    expect(f.rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1);
  });

  it('is empty when nothing is due in that currency', () => {
    expect(forecastByCategory(subs, 'EUR', '2027-01-15', 12)).toEqual({ total: 0, rows: [] });
  });
});

describe('whatIf', () => {
  it('saves the monthly equivalent of what is cancelled', () => {
    const r = whatIf(subs, 'USD', new Set(['chatgpt', 'icloud']));
    expect(r.monthly).toBe(2000 + 999);
    expect(r.annual).toBe((2000 + 999) * 12);
    expect(r.after).toBe(1549);
    expect(r.others).toEqual([]);
  });

  it('keeps other currencies apart and ignores paused plans', () => {
    const r = whatIf(subs, 'USD', new Set(['yandex', 'paused']));
    expect(r.monthly).toBe(0);
    expect(r.others).toEqual([{ currency: 'RUB', monthly: 29900 }]);
  });
});
