import { describe, expect, it, jest } from '@jest/globals';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import type { Subscription } from '../lib/types';
import { advisorSubscriptions, errorFromResponse } from './client';

jest.mock('../sync/supabase', () => ({ supabase: null }));

const sub = (over: Partial<Subscription>): Subscription => ({
  id: 'a',
  name: 'Netflix',
  category: 'entertainment',
  amountMinor: 1549,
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
  notes: 'family account password',
  paymentMethod: 'Visa 4242',
  ...over,
});

describe('advisorSubscriptions', () => {
  it('sends only what the advice needs, never notes or payment methods', () => {
    const out = advisorSubscriptions([sub({}), sub({ id: 'b', status: 'cancelled' }), sub({ id: 'c', name: 'Yt', isTrial: true, currency: 'JPY', amountMinor: 1280 })]);
    expect(out).toEqual([
      { name: 'Netflix', category: 'entertainment', amount: 15.49, currency: 'USD', cycle: 'Monthly', next_date: '2027-01-20', status: 'active' },
      { name: 'Yt', category: 'entertainment', amount: 1280, currency: 'JPY', cycle: 'Monthly (free trial until next date)', next_date: '2027-01-20', status: 'active' },
    ]);
    expect(JSON.stringify(out)).not.toMatch(/Visa|password/);
  });

  it('adds the price in the main currency when there is a rate for it', () => {
    const rates = { perUsd: { USD: 1, EUR: 0.9, UZS: 12500 } as Record<string, number>, date: '2026-12-19', fetchedAt: '2026-12-19T00:00:00Z' } as never;
    const out = advisorSubscriptions(
      [sub({}), sub({ id: 'b', name: 'Kinopoisk', currency: 'UZS', amountMinor: 9900000 }), sub({ id: 'c', name: 'Yt', currency: 'JPY', amountMinor: 1280 })],
      'USD',
      rates,
    );
    expect(out[0]).not.toHaveProperty('converted_amount');
    expect(out[1]).toMatchObject({ amount: 99000, currency: 'UZS', converted_amount: 7.92 });
    expect(out[2]).not.toHaveProperty('converted_amount'); // no JPY rate
  });
});

describe('errorFromResponse', () => {
  const http = (status: number, body: unknown) => new FunctionsHttpError(new Response(JSON.stringify(body), { status }));

  it('maps the server answers', async () => {
    expect((await errorFromResponse(http(402, { error: 'pro_required' }))).code).toBe('pro_required');
    expect((await errorFromResponse(http(429, { error: 'usage_limit' }))).code).toBe('usage_limit');
    expect((await errorFromResponse(http(401, {}))).code).toBe('signed_out');
    const failed = await errorFromResponse(http(502, { error: 'ai_failed', remaining: 30 }));
    expect([failed.code, failed.remaining]).toEqual(['ai_failed', 30]);
    expect((await errorFromResponse(new FunctionsFetchError(new Error('x')))).code).toBe('offline');
  });
});
