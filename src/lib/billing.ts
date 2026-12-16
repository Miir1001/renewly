import {
  addDays,
  addMonths,
  compareISO,
  daysBetween,
  type ISODate,
  parseISODate,
} from './dates';

export type CycleUnit = 'day' | 'week' | 'month' | 'year';

export interface BillingCycle {
  unit: CycleUnit;
  /** Every `count` units, e.g. { unit: 'month', count: 3 } is quarterly. */
  count: number;
}

export type CyclePresetId = 'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'annual' | 'custom';

export const CYCLE_PRESETS: { id: Exclude<CyclePresetId, 'custom'>; label: string; cycle: BillingCycle }[] = [
  { id: 'weekly', label: 'Weekly', cycle: { unit: 'week', count: 1 } },
  { id: 'monthly', label: 'Monthly', cycle: { unit: 'month', count: 1 } },
  { id: 'quarterly', label: 'Every 3 months', cycle: { unit: 'month', count: 3 } },
  { id: 'semiannual', label: 'Every 6 months', cycle: { unit: 'month', count: 6 } },
  { id: 'annual', label: 'Annually', cycle: { unit: 'year', count: 1 } },
];

export function presetFor(cycle: BillingCycle): CyclePresetId {
  return CYCLE_PRESETS.find((p) => p.cycle.unit === cycle.unit && p.cycle.count === cycle.count)?.id ?? 'custom';
}

export function describeCycle(cycle: BillingCycle): string {
  const preset = CYCLE_PRESETS.find((p) => p.cycle.unit === cycle.unit && p.cycle.count === cycle.count);
  if (preset) return preset.label;
  return `Every ${cycle.count} ${cycle.unit}${cycle.count === 1 ? '' : 's'}`;
}

export function shortCycle(cycle: BillingCycle): string {
  const short: Record<CycleUnit, string> = { day: 'day', week: 'wk', month: 'mo', year: 'yr' };
  return cycle.count === 1 ? `/${short[cycle.unit]}` : `/${cycle.count} ${short[cycle.unit]}`;
}

/** Mean Gregorian year length, so long-run projections stay exact over leap years. */
const DAYS_PER_YEAR = 365.2425;

/** How many times a cycle bills in one year (may be fractional). */
export function chargesPerYear(cycle: BillingCycle): number {
  if (cycle.count <= 0) throw new Error('Cycle count must be positive');
  switch (cycle.unit) {
    case 'day':
      return DAYS_PER_YEAR / cycle.count;
    case 'week':
      return DAYS_PER_YEAR / 7 / cycle.count;
    case 'month':
      return 12 / cycle.count;
    case 'year':
      return 1 / cycle.count;
  }
}

/**
 * Normalised monthly cost in minor units, rounded to the nearest minor unit.
 * A weekly $10 plan is ≈ $43.45/month (not $40): there are 52.18 weeks a year.
 */
export function monthlyEquivalent(amountMinor: number, cycle: BillingCycle): number {
  return Math.round((amountMinor * chargesPerYear(cycle)) / 12);
}

export function annualEquivalent(amountMinor: number, cycle: BillingCycle): number {
  return Math.round(amountMinor * chargesPerYear(cycle));
}

/** The billing date after `date`. Monthly/yearly cycles keep their anchor day. */
export function advance(date: ISODate, cycle: BillingCycle, anchorDay: number): ISODate {
  switch (cycle.unit) {
    case 'day':
      return addDays(date, cycle.count);
    case 'week':
      return addDays(date, cycle.count * 7);
    case 'month':
      return addMonths(date, cycle.count, anchorDay);
    case 'year':
      return addMonths(date, cycle.count * 12, anchorDay);
  }
}

/**
 * All billing dates in [from, to] (inclusive), starting from `nextDate`.
 * Dates before `from` are skipped. Bounded by `limit` for safety.
 */
export function occurrencesBetween(
  nextDate: ISODate,
  cycle: BillingCycle,
  anchorDay: number,
  from: ISODate,
  to: ISODate,
  limit = 500,
): ISODate[] {
  const result: ISODate[] = [];
  let date = nextDate;
  for (let i = 0; i < limit * 4 && compareISO(date, to) <= 0; i++) {
    if (compareISO(date, from) >= 0) {
      result.push(date);
      if (result.length >= limit) break;
    }
    date = advance(date, cycle, anchorDay);
  }
  return result;
}

/**
 * Rolls a renewal date forward past `today`. Returns the dates that were
 * passed (assumed charges) and the new upcoming date (which may be today).
 */
export function rollForward(
  nextDate: ISODate,
  cycle: BillingCycle,
  anchorDay: number,
  today: ISODate,
): { passed: ISODate[]; nextDate: ISODate } {
  const passed: ISODate[] = [];
  let date = nextDate;
  while (compareISO(date, today) < 0 && passed.length < 1000) {
    passed.push(date);
    date = advance(date, cycle, anchorDay);
  }
  return { passed, nextDate: date };
}

export function anchorDayOf(date: ISODate): number {
  return parseISODate(date).d;
}

export function daysUntil(date: ISODate, today: ISODate): number {
  return daysBetween(today, date);
}
