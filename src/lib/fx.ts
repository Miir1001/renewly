// Currency conversion for totals. Every subscription keeps its own price and
// currency; only sums, forecasts and comparisons are converted into the
// reporting currency, at daily rates (see src/fx/). Prices are never
// converted with made-up rates: a currency without a rate stays separate.
import { addDays, compareISO } from './dates';
import { currencyDecimals, type CurrencyCode } from './money';
import type { Subscription } from './types';

export interface Rates {
  /** Units of each currency per 1 USD, e.g. { USD: 1, EUR: 0.92, UZS: 12650 }. */
  perUsd: Record<CurrencyCode, number>;
  /** The day the rates are from, YYYY-MM-DD. */
  date: string;
  /** When this device fetched them (ISO timestamp). */
  fetchedAt: string;
}

/** Converts minor units between currencies, or null when either rate is missing. */
export function convertMinor(minor: number, from: CurrencyCode, to: CurrencyCode, rates: Rates | null): number | null {
  if (from === to) return minor;
  const a = rates?.perUsd[from];
  const b = rates?.perUsd[to];
  if (!a || !b || !(a > 0) || !(b > 0)) return null;
  const major = minor / 10 ** currencyDecimals(from);
  return Math.round((major / a) * b * 10 ** currencyDecimals(to));
}

/** A subscription with its amounts in the reporting currency, remembering what it was. */
export type Reported = Subscription & { originalCurrency?: CurrencyCode; originalAmountMinor?: number };

/**
 * The subscriptions with every amount (price, payments, price history) in
 * `currency` where a rate exists. Feed these to the analytics for totals;
 * show the originals in lists. Subscriptions without a rate come back as they
 * are, so the analytics still list them separately.
 */
export function toReporting(subs: Subscription[], currency: CurrencyCode, rates: Rates | null): Reported[] {
  return subs.map((s) => {
    if (s.currency === currency) return s;
    const conv = (m: number, from: CurrencyCode) => convertMinor(m, from, currency, rates);
    const amount = conv(s.amountMinor, s.currency);
    if (amount === null) return s;
    const ok = <T extends { amountMinor: number; currency: CurrencyCode }>(x: T): T => {
      const m = conv(x.amountMinor, x.currency);
      return m === null ? x : { ...x, amountMinor: m, currency };
    };
    return {
      ...s,
      amountMinor: amount,
      currency,
      payments: s.payments.map(ok),
      priceHistory: s.priceHistory.map(ok),
      originalCurrency: s.currency,
      originalAmountMinor: s.amountMinor,
    };
  });
}

/** Currencies that were converted into the reporting currency, for the "≈ converted" note. */
export function convertedCurrencies(subs: Reported[]): CurrencyCode[] {
  return [...new Set(subs.filter((s) => s.status !== 'cancelled' && s.originalCurrency).map((s) => s.originalCurrency!))].sort();
}

/** Rates older than this are refreshed when the app opens. */
export const REFRESH_AFTER_HOURS = 12;
/** Rates older than this are still used, but the note says how old they are. */
export const STALE_AFTER_DAYS = 3;

export function needsRefresh(rates: Rates | null, now: Date): boolean {
  if (!rates) return true;
  return now.getTime() - Date.parse(rates.fetchedAt) > REFRESH_AFTER_HOURS * 3600_000;
}

export function isStale(rates: Rates, today: string): boolean {
  return compareISO(rates.date, addDays(today, -STALE_AFTER_DAYS)) < 0;
}

/**
 * Reads open.er-api.com's answer ({ result, base_code, time_last_update_unix,
 * rates }) or a row list from our exchange_rates table. Null when unusable.
 */
export function parseApiRates(body: unknown, now: Date): Rates | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as { result?: unknown; base_code?: unknown; time_last_update_unix?: unknown; rates?: unknown };
  if (b.result !== 'success' || b.base_code !== 'USD' || typeof b.rates !== 'object' || b.rates === null) return null;
  const perUsd = cleanRates(b.rates as Record<string, unknown>);
  if (!perUsd) return null;
  const date = typeof b.time_last_update_unix === 'number' ? new Date(b.time_last_update_unix * 1000).toISOString().slice(0, 10) : now.toISOString().slice(0, 10);
  return { perUsd, date, fetchedAt: now.toISOString() };
}

export function parseTableRates(rows: unknown, now: Date): Rates | null {
  if (!Array.isArray(rows) || !rows.length) return null;
  const raw: Record<string, unknown> = {};
  let date = '';
  for (const r of rows as { currency?: unknown; per_usd?: unknown; rates_date?: unknown }[]) {
    if (typeof r.currency === 'string') raw[r.currency] = typeof r.per_usd === 'string' ? Number(r.per_usd) : r.per_usd;
    if (typeof r.rates_date === 'string' && r.rates_date > date) date = r.rates_date;
  }
  const perUsd = cleanRates(raw);
  return perUsd && date ? { perUsd, date, fetchedAt: now.toISOString() } : null;
}

function cleanRates(raw: Record<string, unknown>): Record<string, number> | null {
  const perUsd: Record<string, number> = {};
  for (const [code, v] of Object.entries(raw)) {
    if (/^[A-Z]{3}$/.test(code) && typeof v === 'number' && Number.isFinite(v) && v > 0) perUsd[code] = v;
  }
  if (perUsd.USD !== 1) perUsd.USD = 1;
  return Object.keys(perUsd).length > 1 ? perUsd : null;
}

/** Amounts moved into `currency` where a rate exists, for a per-currency sum; `approx` when any was converted. */
export function toReportingAmounts(items: { amountMinor: number; currency: CurrencyCode }[], currency: CurrencyCode, rates: Rates | null) {
  let approx = false;
  const out = items.map((i) => {
    const m = i.currency === currency ? null : convertMinor(i.amountMinor, i.currency, currency, rates);
    if (m === null) return i;
    approx = true;
    return { amountMinor: m, currency };
  });
  return { items: out, approx };
}
