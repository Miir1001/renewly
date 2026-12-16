import type { BillingCycle } from './billing';
import { parseISODate } from './dates';
import { formatMoney } from './money';
import type { Subscription } from './types';

function rrule(cycle: BillingCycle, anchorDay: number): string {
  const freq = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[cycle.unit];
  let rule = `RRULE:FREQ=${freq};INTERVAL=${cycle.count}`;
  // Month-end plans: bill on the anchor day, or the last day when the month is shorter.
  if (cycle.unit === 'month' && anchorDay > 28) rule += `;BYMONTHDAY=${anchorDay === 31 ? -1 : `${anchorDay},-1`};BYSETPOS=1`;
  return rule;
}

function escape(text: string) {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** Builds an iCalendar file with one recurring all-day event per active subscription. */
export function buildICS(subs: Subscription[], stamp: Date = new Date()): string {
  const dtstamp = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Renewly//Renewals//EN', 'CALSCALE:GREGORIAN'];
  for (const s of subs.filter((s) => s.status === 'active')) {
    const { y, m, d } = parseISODate(s.nextDate);
    const date = `${y}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${s.id}@renewly.app`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${date}`,
      `SUMMARY:${escape(`${s.name} ${s.isTrial ? 'trial ends' : 'renews'} · ${formatMoney(s.amountMinor, s.currency)}`)}`,
      ...(s.isTrial ? [] : [rrule(s.cycle, s.anchorDay)]),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
