import { describe, expect, it } from '@jest/globals';

import type { Subscription } from '../lib/types';
import { csvField, exportFileName, reportHTML, subscriptionsCSV } from './exportData';

function sub(p: Partial<Subscription> & Pick<Subscription, 'id' | 'name' | 'amountMinor'>): Subscription {
  return {
    category: 'entertainment',
    currency: 'USD',
    cycle: { unit: 'month', count: 1 },
    nextDate: '2027-01-05',
    anchorDay: 5,
    status: 'active',
    isTrial: false,
    reminderOffsets: [],
    priceHistory: [],
    payments: [],
    createdAt: '2026-11-02T10:00:00Z',
    updatedAt: '',
    ...p,
  };
}

const subs = [
  sub({ id: '1', name: 'Netflix', amountMinor: 1549 }),
  sub({ id: '2', name: 'iCloud+, 2TB', amountMinor: 11988, category: 'cloud', cycle: { unit: 'year', count: 1 }, notes: 'Family "shared"' }),
  sub({ id: '3', name: 'Yandex Plus', amountMinor: 39900, currency: 'RUB', status: 'cancelled' }),
];

describe('CSV export', () => {
  it('has a header and one row per subscription, in each one’s own currency', () => {
    const lines = subscriptionsCSV(subs).replace('\uFEFF', '').trim().split('\r\n');
    expect(lines[0]).toBe('Name,Category,Status,Amount,Currency,Billing cycle,Next renewal,Free trial,Monthly equivalent,Yearly equivalent,Payment method,Notes,Added');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe('"iCloud+, 2TB",Cloud storage,active,119.88,USD,Annually,2027-01-05,no,9.99,119.88,,"Family ""shared""",2026-11-02');
    expect(lines[3]).toContain('Yandex Plus,Entertainment,cancelled,399.00,RUB');
  });

  it('starts with a byte-order mark so spreadsheets read UTF-8', () => {
    expect(subscriptionsCSV([]).startsWith('\uFEFF')).toBe(true);
  });

  it('defuses spreadsheet formulas', () => {
    expect(csvField('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvField('-5')).toBe("'-5");
    expect(csvField('Spotify')).toBe('Spotify');
  });
});

describe('PDF report', () => {
  it('lists active subscriptions with totals and escapes names', () => {
    const html = reportHTML([...subs, sub({ id: '4', name: '<script>x</script>', amountMinor: 100 })], 'USD', '2026-12-19', 'Momin');
    expect(html).toContain('Renewly report for Momin');
    expect(html).toContain('Netflix');
    expect(html).not.toContain('Yandex Plus');
    expect(html).not.toContain('<script>x');
    expect(html).toContain('&lt;script&gt;');
  });

  it('names files by kind and date', () => {
    expect(exportFileName('subscriptions', '2026-12-19', 'csv')).toBe('renewly-subscriptions-2026-12-19.csv');
  });
});
