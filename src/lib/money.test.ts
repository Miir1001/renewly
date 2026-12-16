import { describe, expect, it } from '@jest/globals';

import { parseAmount, sumByCurrency, toInputString } from './money';

describe('parseAmount', () => {
  it('parses decimal input into minor units without float error', () => {
    expect(parseAmount('12.99', 'USD')).toBe(1299);
    expect(parseAmount('0.29', 'USD')).toBe(29); // 0.29 * 100 = 28.999… in floats
    expect(parseAmount('19.9', 'EUR')).toBe(1990);
    expect(parseAmount('7', 'GBP')).toBe(700);
  });

  it('accepts comma decimals and spaces', () => {
    expect(parseAmount('12,99', 'EUR')).toBe(1299);
    expect(parseAmount('1 299.50', 'USD')).toBe(129950);
  });

  it('respects zero-decimal currencies', () => {
    expect(parseAmount('1500', 'JPY')).toBe(1500);
    expect(parseAmount('1500.5', 'JPY')).toBeNull();
  });

  it('rejects invalid input', () => {
    expect(parseAmount('', 'USD')).toBeNull();
    expect(parseAmount('abc', 'USD')).toBeNull();
    expect(parseAmount('-5', 'USD')).toBeNull();
    expect(parseAmount('1.999', 'USD')).toBeNull();
  });
});

describe('toInputString', () => {
  it('round-trips with parseAmount', () => {
    for (const v of [0, 5, 99, 1299, 100000]) {
      expect(parseAmount(toInputString(v, 'USD'), 'USD')).toBe(v);
    }
    expect(toInputString(1500, 'JPY')).toBe('1500');
  });
});

describe('sumByCurrency', () => {
  it('never adds different currencies together', () => {
    const totals = sumByCurrency([
      { amountMinor: 1000, currency: 'USD' },
      { amountMinor: 500, currency: 'EUR' },
      { amountMinor: 250, currency: 'USD' },
    ]);
    expect(totals.get('USD')).toBe(1250);
    expect(totals.get('EUR')).toBe(500);
  });
});
