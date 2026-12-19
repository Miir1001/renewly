// Pure helpers behind the Insights forecast-by-category card and the what-if
// simulator. Amounts are minor units; currencies are never converted.
import { getCategory } from '../data/categories';
import { isActive, paymentsInRange } from './analytics';
import { monthlyEquivalent } from './billing';
import { addDays, addMonths, type ISODate } from './dates';
import type { CurrencyCode } from './money';
import type { CategoryId, Subscription } from './types';

/** Scheduled charges over the next `months` months, per category, in one currency. */
export function forecastByCategory(subs: Subscription[], currency: CurrencyCode, today: ISODate, months: number) {
  const to = addDays(addMonths(today, months), -1);
  const map = new Map<CategoryId, number>();
  let total = 0;
  for (const p of paymentsInRange(subs.filter(isActive), today, to)) {
    if (p.sub.currency !== currency) continue;
    map.set(p.sub.category, (map.get(p.sub.category) ?? 0) + p.amountMinor);
    total += p.amountMinor;
  }
  const rows = [...map.entries()]
    .map(([id, amount]) => ({ category: getCategory(id), amount, share: total ? amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount);
  return { total, rows };
}

/**
 * What cancelling the chosen subscriptions would save, as monthly equivalents.
 * `primary` is in the reporting currency; other currencies are listed apart.
 */
export function whatIf(subs: Subscription[], currency: CurrencyCode, cancelled: ReadonlySet<string>) {
  let monthly = 0;
  let current = 0;
  const others = new Map<CurrencyCode, number>();
  for (const s of subs.filter(isActive)) {
    const m = monthlyEquivalent(s.amountMinor, s.cycle);
    if (s.currency === currency) {
      current += m;
      if (cancelled.has(s.id)) monthly += m;
    } else if (cancelled.has(s.id)) others.set(s.currency, (others.get(s.currency) ?? 0) + m);
  }
  return {
    monthly: Math.round(monthly),
    annual: Math.round(monthly * 12),
    /** Monthly spend in the reporting currency after the cancellations. */
    after: Math.round(current - monthly),
    others: [...others].map(([c, m]) => ({ currency: c, monthly: Math.round(m) })),
  };
}
