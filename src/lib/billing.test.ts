import { describe, expect, it } from '@jest/globals';

import {
  advance,
  annualEquivalent,
  chargesPerYear,
  monthlyEquivalent,
  occurrencesBetween,
  rollForward,
} from './billing';
import { addMonths, daysBetween, isValidISODate } from './dates';

const monthly = { unit: 'month', count: 1 } as const;

describe('monthly and annual equivalents', () => {
  it('leaves monthly prices unchanged', () => {
    expect(monthlyEquivalent(1299, monthly)).toBe(1299);
    expect(annualEquivalent(1299, monthly)).toBe(15588);
  });

  it('divides annual plans by 12', () => {
    expect(monthlyEquivalent(11988, { unit: 'year', count: 1 })).toBe(999);
  });

  it('converts quarterly and half-yearly plans', () => {
    expect(monthlyEquivalent(3000, { unit: 'month', count: 3 })).toBe(1000);
    expect(monthlyEquivalent(6000, { unit: 'month', count: 6 })).toBe(1000);
  });

  it('uses 52.18 weeks per year for weekly plans, not 4 weeks a month', () => {
    // $10/week × 52.1775 weeks ÷ 12 ≈ $43.48/month
    expect(monthlyEquivalent(1000, { unit: 'week', count: 1 })).toBe(4348);
    expect(annualEquivalent(1000, { unit: 'week', count: 1 })).toBe(52178);
  });

  it('handles custom intervals', () => {
    expect(chargesPerYear({ unit: 'week', count: 2 })).toBeCloseTo(26.09, 2);
    expect(monthlyEquivalent(2400, { unit: 'year', count: 2 })).toBe(100);
  });

  it('rejects a zero-length cycle', () => {
    expect(() => chargesPerYear({ unit: 'month', count: 0 })).toThrow();
  });
});

describe('advancing renewal dates', () => {
  it('keeps month-end anchors instead of drifting', () => {
    let d = '2027-01-31';
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      d = advance(d, monthly, 31);
      seen.push(d);
    }
    expect(seen).toEqual(['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  });

  it('handles leap years for annual plans billed on 29 February', () => {
    expect(advance('2028-02-29', { unit: 'year', count: 1 }, 29)).toBe('2029-02-28');
    expect(addMonths('2029-02-28', 36, 29)).toBe('2032-02-29');
  });

  it('adds weeks and days exactly, across DST changes', () => {
    expect(advance('2027-03-08', { unit: 'week', count: 1 }, 8)).toBe('2027-03-15');
    expect(advance('2027-10-28', { unit: 'day', count: 7 }, 28)).toBe('2027-11-04');
  });

  it('crosses year boundaries', () => {
    expect(advance('2026-12-15', { unit: 'month', count: 3 }, 15)).toBe('2027-03-15');
  });
});

describe('occurrences and roll-forward', () => {
  it('lists every renewal in a range', () => {
    expect(occurrencesBetween('2027-01-10', monthly, 10, '2027-01-01', '2027-04-30')).toEqual([
      '2027-01-10',
      '2027-02-10',
      '2027-03-10',
      '2027-04-10',
    ]);
  });

  it('skips renewals before the range start', () => {
    expect(occurrencesBetween('2027-01-10', monthly, 10, '2027-03-01', '2027-03-31')).toEqual(['2027-03-10']);
  });

  it('rolls past dates forward and reports what was passed', () => {
    const r = rollForward('2027-01-05', monthly, 5, '2027-03-20');
    expect(r.passed).toEqual(['2027-01-05', '2027-02-05', '2027-03-05']);
    expect(r.nextDate).toBe('2027-04-05');
  });

  it('keeps a renewal due today as upcoming', () => {
    expect(rollForward('2027-03-20', monthly, 20, '2027-03-20')).toEqual({ passed: [], nextDate: '2027-03-20' });
  });
});

describe('dates', () => {
  it('validates calendar dates', () => {
    expect(isValidISODate('2027-02-29')).toBe(false);
    expect(isValidISODate('2028-02-29')).toBe(true);
    expect(isValidISODate('2027-13-01')).toBe(false);
  });

  it('counts days between dates', () => {
    expect(daysBetween('2027-12-31', '2028-01-01')).toBe(1);
    expect(daysBetween('2027-03-01', '2027-02-01')).toBe(-28);
  });
});
