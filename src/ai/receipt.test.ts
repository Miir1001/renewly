import { describe, expect, it } from '@jest/globals';

import { receiptToDraft, type ScannedReceipt } from './receipt';

const R: ScannedReceipt = {
  is_subscription: true,
  service_name: 'Spotify Premium',
  amount: 11.99,
  currency: 'usd',
  billing_cycle: 'monthly',
  charge_date: '2027-01-02',
  next_renewal_date: null,
  is_trial: false,
  notes: 'Individual plan',
};
const TODAY = '2027-01-15';

describe('receiptToDraft', () => {
  it('fills the form from a full receipt and matches the catalog', () => {
    expect(receiptToDraft(R, TODAY, 'EUR')).toEqual({
      serviceId: 'spotify',
      name: 'Spotify Premium',
      category: 'music',
      amount: '11.99',
      currency: 'USD',
      cycle: { unit: 'month', count: 1 },
      nextDate: '2027-02-02',
      isTrial: false,
      notes: 'Individual plan',
      url: 'https://www.spotify.com',
      cancelUrl: 'https://www.spotify.com/account/subscription/',
      missing: [],
    });
  });

  it('uses a printed renewal date that is still ahead', () => {
    expect(receiptToDraft({ ...R, next_renewal_date: '2027-03-01' }, TODAY, 'USD').nextDate).toBe('2027-03-01');
  });

  it('rolls an old charge date forward past today', () => {
    const d = receiptToDraft({ ...R, charge_date: '2026-10-05', billing_cycle: 'annual' }, TODAY, 'USD');
    expect(d.nextDate).toBe('2027-10-05');
    expect(d.cycle).toEqual({ unit: 'year', count: 1 });
  });

  it('lists what the receipt did not show instead of guessing', () => {
    const d = receiptToDraft(
      { ...R, service_name: null, amount: null, currency: 'XYZ', billing_cycle: null, charge_date: null, notes: null },
      TODAY,
      'EUR',
    );
    expect(d.missing).toEqual(['name', 'currency', 'amount', 'cycle', 'date']);
    expect(d.name).toBe('');
    expect(d.amount).toBe('');
    expect(d.currency).toBe('EUR');
    expect(d.nextDate).toBe('2027-02-15');
    expect(d.serviceId).toBeUndefined();
  });

  it('formats zero-decimal currencies', () => {
    expect(receiptToDraft({ ...R, amount: 1200, currency: 'JPY' }, TODAY, 'USD').amount).toBe('1200');
  });
});
