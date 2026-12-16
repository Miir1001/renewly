/**
 * Money is always stored as an integer number of minor units (cents, pence…)
 * together with its ISO 4217 currency code. Never store floats for amounts.
 */

export type CurrencyCode = string;

export interface CurrencyInfo {
  code: CurrencyCode;
  name: string;
  /** Number of minor-unit digits (ISO 4217 exponent). */
  decimals: number;
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: 'USD', name: 'US Dollar', decimals: 2 },
  { code: 'EUR', name: 'Euro', decimals: 2 },
  { code: 'GBP', name: 'British Pound', decimals: 2 },
  { code: 'UZS', name: 'Uzbekistani Som', decimals: 2 },
  { code: 'RUB', name: 'Russian Ruble', decimals: 2 },
  { code: 'KZT', name: 'Kazakhstani Tenge', decimals: 2 },
  { code: 'TRY', name: 'Turkish Lira', decimals: 2 },
  { code: 'AED', name: 'UAE Dirham', decimals: 2 },
  { code: 'INR', name: 'Indian Rupee', decimals: 2 },
  { code: 'JPY', name: 'Japanese Yen', decimals: 0 },
  { code: 'KRW', name: 'South Korean Won', decimals: 0 },
  { code: 'CAD', name: 'Canadian Dollar', decimals: 2 },
  { code: 'AUD', name: 'Australian Dollar', decimals: 2 },
  { code: 'CHF', name: 'Swiss Franc', decimals: 2 },
  { code: 'PLN', name: 'Polish Złoty', decimals: 2 },
  { code: 'BRL', name: 'Brazilian Real', decimals: 2 },
];

export function currencyDecimals(code: CurrencyCode): number {
  return CURRENCIES.find((c) => c.code === code)?.decimals ?? 2;
}

/**
 * Parses user input such as "12.99", "12,99" or "1 299" into minor units.
 * Returns null when the input is not a valid non-negative amount for the currency.
 */
export function parseAmount(input: string, currency: CurrencyCode): number | null {
  const decimals = currencyDecimals(currency);
  const cleaned = input.trim().replace(/[\s ']/g, '').replace(',', '.');
  if (cleaned === '') return null;
  const pattern = decimals === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{0,${decimals}})?$`);
  if (!pattern.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const fracPadded = (frac + '0'.repeat(decimals)).slice(0, decimals);
  const minor = Number(whole) * 10 ** decimals + (decimals ? Number(fracPadded) : 0);
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Converts minor units to a plain editable string, e.g. 1299 → "12.99". */
export function toInputString(minor: number, currency: CurrencyCode): string {
  const decimals = currencyDecimals(currency);
  if (decimals === 0) return String(minor);
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 10 ** decimals);
  const frac = String(abs % 10 ** decimals).padStart(decimals, '0');
  return `${sign}${whole}.${frac}`;
}

export function formatMoney(
  minor: number,
  currency: CurrencyCode,
  opts: { compact?: boolean } = {},
): string {
  const decimals = currencyDecimals(currency);
  const value = minor / 10 ** decimals;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: opts.compact && Number.isInteger(value) ? 0 : decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return `${toInputString(minor, currency)} ${currency}`;
  }
}

/** Sums amounts grouped by currency. Amounts in different currencies are never added together. */
export function sumByCurrency(items: { amountMinor: number; currency: CurrencyCode }[]) {
  const totals = new Map<CurrencyCode, number>();
  for (const { amountMinor, currency } of items) {
    totals.set(currency, (totals.get(currency) ?? 0) + amountMinor);
  }
  return totals;
}
