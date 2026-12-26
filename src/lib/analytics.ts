import { getCategory } from '../data/categories';
import { annualEquivalent, monthlyEquivalent, occurrencesBetween } from './billing';
import { addDays, addMonths, compareISO, daysBetween, type ISODate } from './dates';
import { type CurrencyCode, formatMoney } from './money';
import type { CategoryId, Subscription } from './types';

export interface Upcoming {
  sub: Subscription;
  date: ISODate;
  amountMinor: number;
}

export const isActive = (s: Subscription) => s.status === 'active';

/** Totals per currency. Different currencies are reported separately, never converted silently. */
export function totalsByCurrency(subs: Subscription[]) {
  const map = new Map<CurrencyCode, { monthly: number; annual: number; count: number }>();
  for (const s of subs.filter(isActive)) {
    const t = map.get(s.currency) ?? { monthly: 0, annual: 0, count: 0 };
    t.monthly += monthlyEquivalent(s.amountMinor, s.cycle);
    t.annual += annualEquivalent(s.amountMinor, s.cycle);
    t.count += 1;
    map.set(s.currency, t);
  }
  return [...map.entries()]
    .map(([currency, t]) => ({ currency, ...t }))
    .sort((a, b) => b.count - a.count);
}

/** The total in the reporting currency, plus any other currencies listed separately. */
export function primaryTotals(subs: Subscription[], reportingCurrency: CurrencyCode) {
  const all = totalsByCurrency(subs);
  const primary = all.find((t) => t.currency === reportingCurrency) ?? {
    currency: reportingCurrency,
    monthly: 0,
    annual: 0,
    count: 0,
  };
  return { primary, others: all.filter((t) => t.currency !== reportingCurrency) };
}

export function upcomingPayments(subs: Subscription[], today: ISODate, days: number): Upcoming[] {
  const end = addDays(today, days);
  const items: Upcoming[] = [];
  for (const sub of subs.filter(isActive)) {
    for (const date of occurrencesBetween(sub.nextDate, sub.cycle, sub.anchorDay, today, end, 60)) {
      items.push({ sub, date, amountMinor: sub.amountMinor });
    }
  }
  return items.sort((a, b) => compareISO(a.date, b.date) || b.amountMinor - a.amountMinor);
}

export function paymentsInRange(subs: Subscription[], from: ISODate, to: ISODate): Upcoming[] {
  const items: Upcoming[] = [];
  for (const sub of subs) {
    // Past: recorded payments. Future: projected renewals for active plans.
    for (const p of sub.payments) {
      if (compareISO(p.date, from) >= 0 && compareISO(p.date, to) <= 0) {
        items.push({ sub, date: p.date, amountMinor: p.amountMinor });
      }
    }
    if (sub.status === 'active') {
      for (const date of occurrencesBetween(sub.nextDate, sub.cycle, sub.anchorDay, from, to, 60)) {
        items.push({ sub, date, amountMinor: sub.amountMinor });
      }
    }
  }
  return items.sort((a, b) => compareISO(a.date, b.date));
}

export interface Forecast {
  months: number;
  /** Charges in the reporting currency from today until the end of the period. */
  total: number;
  /** How many of those are yearly renewals. */
  annualRenewals: number;
  /** Charges in other currencies, which aren't converted. */
  others: { currency: CurrencyCode; total: number }[];
}

/**
 * What subscriptions will cost over the next `months` months, counting every
 * scheduled renewal (annual ones included) from today.
 */
export function forecast(subs: Subscription[], currency: CurrencyCode, today: ISODate, months: number): Forecast {
  const to = addDays(addMonths(today, months), -1);
  let total = 0;
  let annualRenewals = 0;
  const others = new Map<CurrencyCode, number>();
  for (const p of paymentsInRange(subs, today, to)) {
    if (p.sub.currency === currency) {
      total += p.amountMinor;
      if (p.sub.cycle.unit === 'year') annualRenewals += 1;
    } else others.set(p.sub.currency, (others.get(p.sub.currency) ?? 0) + p.amountMinor);
  }
  return { months, total, annualRenewals, others: [...others].map(([c, t]) => ({ currency: c, total: t })) };
}

export function byCategory(subs: Subscription[], currency: CurrencyCode) {
  const map = new Map<CategoryId, { monthly: number; count: number }>();
  for (const s of subs.filter((s) => isActive(s) && s.currency === currency)) {
    const t = map.get(s.category) ?? { monthly: 0, count: 0 };
    t.monthly += monthlyEquivalent(s.amountMinor, s.cycle);
    t.count += 1;
    map.set(s.category, t);
  }
  return [...map.entries()]
    .map(([id, t]) => ({ category: getCategory(id), ...t }))
    .sort((a, b) => b.monthly - a.monthly);
}

export function mostExpensive(subs: Subscription[], currency: CurrencyCode, n = 5) {
  return subs
    .filter((s) => isActive(s) && s.currency === currency)
    .map((s) => ({ sub: s, monthly: monthlyEquivalent(s.amountMinor, s.cycle) }))
    .sort((a, b) => b.monthly - a.monthly)
    .slice(0, n);
}

export type InsightKind = 'trial' | 'annual' | 'overlap' | 'price' | 'paused' | 'expensive';

export interface Insight {
  id: string;
  kind: InsightKind;
  title: string;
  body: string;
  tone: 'info' | 'warning' | 'success';
  subscriptionIds: string[];
}

/**
 * Rule-based insights from what the user entered. Wording is careful: Renewly
 * does not know whether a service is used, so it suggests reviewing rather than
 * claiming savings.
 */
export function buildInsights(subs: Subscription[], currency: CurrencyCode, today: ISODate): Insight[] {
  const insights: Insight[] = [];
  const active = subs.filter(isActive);

  for (const s of active.filter((s) => s.isTrial)) {
    const days = daysBetween(today, s.nextDate);
    if (days >= 0 && days <= 7) {
      insights.push({
        id: `trial-${s.id}`,
        kind: 'trial',
        tone: 'warning',
        title: `${s.name} trial ends ${days === 0 ? 'today' : `in ${days} day${days === 1 ? '' : 's'}`}`,
        body: `It becomes a paid plan at ${formatMoney(s.amountMinor, s.currency)} unless you cancel before then.`,
        subscriptionIds: [s.id],
      });
    }
  }

  for (const s of active.filter((s) => !s.isTrial && (s.cycle.unit === 'year' || (s.cycle.unit === 'month' && s.cycle.count >= 6)))) {
    const days = daysBetween(today, s.nextDate);
    if (days >= 0 && days <= 30) {
      insights.push({
        id: `annual-${s.id}`,
        kind: 'annual',
        tone: 'info',
        title: `${s.name} renews in ${days} day${days === 1 ? '' : 's'}`,
        body: `A larger charge of ${formatMoney(s.amountMinor, s.currency)} is coming up. Now is a good time to decide whether to keep it.`,
        subscriptionIds: [s.id],
      });
    }
  }

  const groups = new Map<string, Subscription[]>();
  for (const s of active.filter((s) => s.currency === currency)) {
    const key = s.category;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  for (const [cat, list] of groups) {
    if (list.length >= 3 && cat !== 'other') {
      const monthly = list.reduce((sum, s) => sum + monthlyEquivalent(s.amountMinor, s.cycle), 0);
      const cheapest = Math.min(...list.map((s) => monthlyEquivalent(s.amountMinor, s.cycle)));
      insights.push({
        id: `overlap-${cat}`,
        kind: 'overlap',
        tone: 'info',
        title: `${list.length} ${getCategory(cat as CategoryId).name.toLowerCase()} subscriptions`,
        body: `Together they cost ${formatMoney(monthly, currency)} a month. If you no longer use one of them, dropping even the cheapest would save about ${formatMoney(cheapest * 12, currency)} a year.`,
        subscriptionIds: list.map((s) => s.id),
      });
    }
  }

  for (const s of active) {
    const h = s.priceHistory;
    if (h.length >= 2) {
      const prev = h[h.length - 2];
      const cur = h[h.length - 1];
      if (prev.currency === cur.currency && cur.amountMinor > prev.amountMinor && daysBetween(cur.changedAt, today) <= 90) {
        const pct = Math.round(((cur.amountMinor - prev.amountMinor) / prev.amountMinor) * 100);
        insights.push({
          id: `price-${s.id}`,
          kind: 'price',
          tone: 'warning',
          title: `${s.name} went up ${pct}%`,
          body: `You recorded a change from ${formatMoney(prev.amountMinor, prev.currency)} to ${formatMoney(cur.amountMinor, cur.currency)}.`,
          subscriptionIds: [s.id],
        });
      }
    }
  }

  const top = mostExpensive(subs, currency, 1)[0];
  const totalMonthly = active
    .filter((s) => s.currency === currency)
    .reduce((sum, s) => sum + monthlyEquivalent(s.amountMinor, s.cycle), 0);
  if (top && active.length >= 3 && top.monthly / totalMonthly >= 0.35) {
    insights.push({
      id: `expensive-${top.sub.id}`,
      kind: 'expensive',
      tone: 'info',
      title: `${top.sub.name} is ${Math.round((top.monthly / totalMonthly) * 100)}% of your spending`,
      body: `It costs ${formatMoney(top.monthly, currency)} a month on average. Check whether a cheaper tier or annual billing is available.`,
      subscriptionIds: [top.sub.id],
    });
  }

  const paused = subs.filter((s) => s.status === 'paused');
  if (paused.length) {
    insights.push({
      id: 'paused',
      kind: 'paused',
      tone: 'success',
      title: `${paused.length} paused subscription${paused.length === 1 ? '' : 's'}`,
      body: 'Paused plans are excluded from totals and reminders. Cancel them if you are sure you will not resume.',
      subscriptionIds: paused.map((s) => s.id),
    });
  }

  const order: InsightKind[] = ['trial', 'price', 'annual', 'overlap', 'expensive', 'paused'];
  return insights.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}
