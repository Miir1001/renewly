import { describe, expect, it } from '@jest/globals';

import { buildInsights, forecast, primaryTotals, upcomingPayments } from './analytics';
import { buildICS } from './ics';
import { planReminders } from './reminders';
import type { Subscription } from './types';

const TODAY = '2027-03-10';

function sub(partial: Partial<Subscription> & Pick<Subscription, 'id' | 'name' | 'amountMinor'>): Subscription {
  return {
    category: 'entertainment',
    currency: 'USD',
    cycle: { unit: 'month', count: 1 },
    nextDate: '2027-03-15',
    anchorDay: 15,
    status: 'active',
    isTrial: false,
    reminderOffsets: [3, 1],
    priceHistory: [],
    payments: [],
    createdAt: '',
    updatedAt: '',
    ...partial,
  };
}

const subs: Subscription[] = [
  sub({ id: 'a', name: 'Netflix', amountMinor: 1549 }),
  sub({ id: 'b', name: 'Disney+', amountMinor: 1399, nextDate: '2027-03-11', anchorDay: 11 }),
  sub({ id: 'c', name: 'Max', amountMinor: 999, nextDate: '2027-04-02', anchorDay: 2 }),
  sub({ id: 'd', name: 'iCloud+', amountMinor: 3588, category: 'cloud', cycle: { unit: 'year', count: 1 }, nextDate: '2027-03-30', anchorDay: 30 }),
  sub({ id: 'e', name: 'Spotify', amountMinor: 1099, currency: 'EUR', category: 'music' }),
  sub({ id: 'f', name: 'Adobe', amountMinor: 2299, category: 'productivity', isTrial: true, nextDate: '2027-03-13', anchorDay: 13 }),
  sub({ id: 'g', name: 'Old gym', amountMinor: 4000, status: 'paused', category: 'fitness' }),
];

describe('totals', () => {
  it('sums only active subscriptions in the reporting currency', () => {
    const { primary, others } = primaryTotals(subs, 'USD');
    // 1549 + 1399 + 999 + 3588/12 (=299) + 2299
    expect(primary.monthly).toBe(1549 + 1399 + 999 + 299 + 2299);
    expect(primary.count).toBe(5);
    expect(others).toEqual([{ currency: 'EUR', monthly: 1099, annual: 13188, count: 1 }]);
  });
});

describe('upcoming payments', () => {
  it('includes every renewal in the window, sorted by date', () => {
    const items = upcomingPayments(subs, TODAY, 30);
    expect(items.map((i) => `${i.sub.id}:${i.date}`)).toEqual([
      'b:2027-03-11',
      'f:2027-03-13',
      'a:2027-03-15',
      'e:2027-03-15',
      'd:2027-03-30',
      'c:2027-04-02',
    ]);
  });
});

describe('insights', () => {
  const insights = buildInsights(subs, 'USD', TODAY);

  it('warns about trials ending soon, first', () => {
    expect(insights[0].kind).toBe('trial');
    expect(insights[0].title).toBe('Adobe trial ends in 3 days');
  });

  it('flags annual renewals within 30 days', () => {
    expect(insights.find((i) => i.kind === 'annual')?.subscriptionIds).toEqual(['d']);
  });

  it('points out overlapping categories with hypothetical wording', () => {
    const overlap = insights.find((i) => i.kind === 'overlap');
    expect(overlap?.subscriptionIds.sort()).toEqual(['a', 'b', 'c']);
    expect(overlap?.body).toMatch(/If you no longer use one/);
  });

  it('mentions paused subscriptions', () => {
    expect(insights.some((i) => i.kind === 'paused')).toBe(true);
  });
});

describe('reminders', () => {
  it('plans reminders before each renewal and skips past ones', () => {
    const r = planReminders(subs, TODAY, 10);
    const forB = r.filter((x) => x.subscriptionId === 'b').map((x) => `${x.date}:${x.daysBefore}`);
    // Renewal on 11 Mar: the 3-day reminder (8 Mar) is past, the 1-day one is today.
    expect(forB).toEqual(['2027-03-10:1']);
    const trial = r.find((x) => x.subscriptionId === 'f' && x.daysBefore === 3);
    expect(trial?.date).toBe(TODAY);
    expect(trial?.title).toBe('Adobe trial ends in 3 days');
    expect(r.some((x) => x.subscriptionId === 'g')).toBe(false);
  });

  it('caps the number of reminders', () => {
    expect(planReminders(subs, TODAY, 365, 10)).toHaveLength(10);
  });
});

describe('calendar export', () => {
  it('creates one recurring event per active subscription', () => {
    const ics = buildICS(subs, new Date('2027-03-10T12:00:00Z'));
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(6);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270330');
    expect(ics).toContain('RRULE:FREQ=YEARLY;INTERVAL=1');
    expect(ics).not.toContain('Old gym');
  });
});

describe('forecast', () => {
  it('adds up every scheduled charge in the next 3 months, annual renewals included', () => {
    const f = forecast(subs, 'USD', TODAY, 3);
    // Netflix, Disney+, Max and Adobe three times each; iCloud+ once (yearly, on 30 March).
    expect(f.total).toBe(3 * (1549 + 1399 + 999 + 2299) + 3588);
    expect(f.annualRenewals).toBe(1);
    expect(f.others).toEqual([{ currency: 'EUR', total: 3 * 1099 }]);
  });

  it('covers a whole year without counting the next year’s renewal', () => {
    const f = forecast(subs, 'USD', TODAY, 12);
    expect(f.total).toBe(12 * (1549 + 1399 + 999 + 2299) + 3588);
    expect(f.annualRenewals).toBe(1);
  });

  it('is empty without active subscriptions', () => {
    expect(forecast([], 'USD', TODAY, 6)).toEqual({ months: 6, total: 0, annualRenewals: 0, others: [] });
  });
});
