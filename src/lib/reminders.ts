import { occurrencesBetween } from './billing';
import { addDays, compareISO, type ISODate } from './dates';
import { formatMoney } from './money';
import type { Subscription } from './types';

export interface PlannedReminder {
  subscriptionId: string;
  /** Calendar day the reminder fires on. */
  date: ISODate;
  /** The renewal it is about. */
  renewalDate: ISODate;
  daysBefore: number;
  title: string;
  body: string;
}

export const REMINDER_OPTIONS = [
  { days: 7, label: '7 days before' },
  { days: 3, label: '3 days before' },
  { days: 1, label: '1 day before' },
  { days: 0, label: 'On the day' },
];

/** iOS keeps at most 64 pending local notifications per app; leave headroom. */
export const MAX_LOCAL_REMINDERS = 60;

/**
 * Plans reminders for every active subscription within `horizonDays`, soonest
 * first. Reminders whose day has already passed are dropped; a reminder for
 * today is kept (the scheduler drops it if its hour has passed).
 */
export function planReminders(
  subs: Subscription[],
  today: ISODate,
  horizonDays = 120,
  max = MAX_LOCAL_REMINDERS,
): PlannedReminder[] {
  const end = addDays(today, horizonDays);
  const planned: PlannedReminder[] = [];
  for (const s of subs) {
    if (s.status !== 'active' || s.reminderOffsets.length === 0) continue;
    const maxOffset = Math.max(...s.reminderOffsets);
    const renewals = s.isTrial
      ? [s.nextDate]
      : occurrencesBetween(s.nextDate, s.cycle, s.anchorDay, today, addDays(end, maxOffset), 24);
    for (const renewal of renewals) {
      for (const offset of s.reminderOffsets) {
        const date = addDays(renewal, -offset);
        if (compareISO(date, today) < 0 || compareISO(date, end) > 0) continue;
        planned.push({
          subscriptionId: s.id,
          date,
          renewalDate: renewal,
          daysBefore: offset,
          ...reminderText(s, offset),
        });
      }
    }
  }
  return planned.sort((a, b) => compareISO(a.date, b.date)).slice(0, max);
}

function reminderText(s: Subscription, daysBefore: number) {
  const amount = formatMoney(s.amountMinor, s.currency);
  const when = daysBefore === 0 ? 'today' : daysBefore === 1 ? 'tomorrow' : `in ${daysBefore} days`;
  if (s.isTrial) {
    return {
      title: `${s.name} trial ends ${when}`,
      body: `You'll be charged ${amount} unless you cancel before then.`,
    };
  }
  return {
    title: `${s.name} renews ${when}`,
    body: `${amount} will be charged${s.paymentMethod ? ` to ${s.paymentMethod}` : ''}.`,
  };
}
