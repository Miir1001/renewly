/**
 * Billing dates are calendar dates, not instants: a renewal "on 31 March" is
 * 31 March wherever the user is. They are stored as ISO "YYYY-MM-DD" strings
 * and all arithmetic here is done on calendar fields, never on timestamps,
 * so daylight-saving changes and time zones cannot shift a renewal by a day.
 */

export type ISODate = string; // YYYY-MM-DD

export interface YMD {
  y: number;
  m: number; // 1–12
  d: number;
}

export function parseISODate(iso: ISODate): YMD {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) throw new Error(`Invalid date: ${iso}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function isValidISODate(iso: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return false;
  const m = Number(match[2]);
  const d = Number(match[3]);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(Number(match[1]), m);
}

export function toISODate({ y, m, d }: YMD): ISODate {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Today's date in the device's local time zone. */
export function todayISO(now: Date = new Date()): ISODate {
  return toISODate({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });
}

/** Days since 1970-01-01 for a calendar date (time-zone independent). */
export function dayNumber(iso: ISODate): number {
  const { y, m, d } = parseISODate(iso);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function fromDayNumber(n: number): ISODate {
  const dt = new Date(n * 86_400_000);
  return toISODate({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
}

export function addDays(iso: ISODate, days: number): ISODate {
  return fromDayNumber(dayNumber(iso) + days);
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return dayNumber(to) - dayNumber(from);
}

/**
 * Adds whole months, placing the result on `anchorDay` clamped to the length
 * of the target month. Using a fixed anchor (rather than the previous date's
 * day) means 31 Jan → 28 Feb → 31 Mar instead of drifting to the 28th forever.
 */
export function addMonths(iso: ISODate, months: number, anchorDay?: number): ISODate {
  const { y, m, d } = parseISODate(iso);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return toISODate({ y: ny, m: nm, d: day });
}

export function compareISO(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function startOfMonth(iso: ISODate): ISODate {
  const { y, m } = parseISODate(iso);
  return toISODate({ y, m, d: 1 });
}

export function endOfMonth(iso: ISODate): ISODate {
  const { y, m } = parseISODate(iso);
  return toISODate({ y, m, d: daysInMonth(y, m) });
}

/** Day of week, 0 = Sunday. */
export function weekday(iso: ISODate): number {
  const { y, m, d } = parseISODate(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Local Date at a given hour on a calendar date, for scheduling notifications. */
export function localDateAt(iso: ISODate, hour: number, minute = 0): Date {
  const { y, m, d } = parseISODate(iso);
  return new Date(y, m - 1, d, hour, minute, 0, 0);
}

export function formatDate(iso: ISODate, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  const { y, m, d } = parseISODate(iso);
  return new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function relativeDays(iso: ISODate, today: ISODate): string {
  const n = daysBetween(today, iso);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return `In ${n} days`;
  if (n < 0) return `${-n} days ago`;
  return formatDate(iso);
}

/** "just now", "5 min ago", "at 14:05", or a date, for a past timestamp. */
export function formatSyncTime(isoTimestamp: string, now: Date = new Date()): string {
  const t = new Date(isoTimestamp);
  const mins = Math.round((now.getTime() - t.getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (t.toDateString() === now.toDateString()) {
    return `at ${new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(t)}`;
  }
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(t);
}
