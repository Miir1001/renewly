import { type Category } from "../data/categories";
import {
  byCategory,
  buildInsights,
  type Insight,
  paymentsInRange,
  upcomingPayments,
  type Upcoming,
} from "./analytics";
import { shortCycle } from "./billing";
import {
  compareISO,
  endOfMonth,
  formatDate,
  type ISODate,
  startOfMonth,
} from "./dates";
import { type CurrencyCode, formatMoney } from "./money";
import type { Subscription } from "./types";

/** What this calendar month costs: already charged so far, and still to come (today included). */
export interface MonthProgress {
  paid: number;
  remaining: number;
  total: number;
  /** Charges still to come this month, soonest first. */
  remainingCount: number;
}

export function monthProgress(
  subs: Subscription[],
  currency: CurrencyCode,
  today: ISODate,
): MonthProgress {
  const inMonth = paymentsInRange(
    subs,
    startOfMonth(today),
    endOfMonth(today),
  ).filter((p) => p.sub.currency === currency);
  let paid = 0;
  let remaining = 0;
  let remainingCount = 0;
  for (const p of inMonth) {
    if (compareISO(p.date, today) < 0) paid += p.amountMinor;
    else {
      remaining += p.amountMinor;
      remainingCount += 1;
    }
  }
  return { paid, remaining, total: paid + remaining, remainingCount };
}

export interface AttentionItem {
  id: string;
  kind: "trial" | "price" | "annual";
  tone: "warning" | "info";
  subscriptionId: string;
  title: string;
  /** One short line: what happens, and when. */
  detail: string;
}

/** Things worth acting on soon, most urgent kind first: trials about to convert, price rises, big renewals. */
export function attentionItems(
  subs: Subscription[],
  currency: CurrencyCode,
  today: ISODate,
): AttentionItem[] {
  const order: AttentionItem["kind"][] = ["trial", "price", "annual"];
  const items: AttentionItem[] = [];
  for (const i of buildInsights(subs, currency, today)) {
    const sub = subs.find((s) => s.id === i.subscriptionIds[0]);
    if (!sub || !order.includes(i.kind as AttentionItem["kind"])) continue;
    const kind = i.kind as AttentionItem["kind"];
    const price = formatMoney(sub.amountMinor, sub.currency);
    const on = formatDate(sub.nextDate, { day: "numeric", month: "short" });
    let detail: string;
    if (kind === "trial")
      detail = `Then ${price}${shortCycle(sub.cycle)} from ${on}`;
    else if (kind === "annual") detail = `${price} on ${on}. Keep it?`;
    else {
      const h = sub.priceHistory;
      detail = `${formatMoney(h[h.length - 2].amountMinor, h[h.length - 2].currency)} → ${price}${shortCycle(sub.cycle)}`;
    }
    items.push({
      id: i.id,
      kind,
      tone: i.tone === "warning" ? "warning" : "info",
      subscriptionId: sub.id,
      title: i.title,
      detail,
    });
  }
  return items.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** One general suggestion (overlaps, the biggest cost, paused plans) for the bottom of Home. */
export function homeTip(
  subs: Subscription[],
  currency: CurrencyCode,
  today: ISODate,
): Insight | undefined {
  return buildInsights(subs, currency, today).find(
    (i) => i.kind === "overlap" || i.kind === "expensive",
  );
}

export interface DayGroup {
  date: ISODate;
  /** Per currency, so different currencies are never added together. */
  totals: { currency: CurrencyCode; amountMinor: number }[];
  items: Upcoming[];
}

/** Upcoming charges for the next `days` days (today included), grouped by day. */
export function upcomingByDay(
  subs: Subscription[],
  today: ISODate,
  days: number,
): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const u of upcomingPayments(subs, today, days - 1)) {
    let g = groups[groups.length - 1];
    if (!g || g.date !== u.date)
      groups.push((g = { date: u.date, totals: [], items: [] }));
    g.items.push(u);
    const t = g.totals.find((x) => x.currency === u.sub.currency);
    if (t) t.amountMinor += u.amountMinor;
    else
      g.totals.push({ currency: u.sub.currency, amountMinor: u.amountMinor });
  }
  return groups;
}

export interface CategoryShare {
  category: Pick<Category, "id" | "name" | "color" | "icon">;
  monthly: number;
  /** Whole percent of the monthly total; shares add up to 100. */
  percent: number;
}

/** Monthly spending by category: the biggest `max - 1`, then everything else as one "Other" share. */
export function categoryShares(
  subs: Subscription[],
  currency: CurrencyCode,
  max = 4,
): CategoryShare[] {
  const all = byCategory(subs, currency);
  const total = all.reduce((s, c) => s + c.monthly, 0);
  if (!total) return [];
  const top = all.length > max ? all.slice(0, max - 1) : all;
  const rest = all.slice(top.length);
  const shares: Omit<CategoryShare, "percent">[] = top.map((c) => ({
    category: c.category,
    monthly: c.monthly,
  }));
  if (rest.length) {
    shares.push({
      category: {
        id: "other",
        name: `${rest.length} more`,
        color: "#9AA1AC",
        icon: "ellipsis-horizontal-circle-outline",
      },
      monthly: rest.reduce((s, c) => s + c.monthly, 0),
    });
  }
  // Largest-remainder rounding, so the shown percentages add up to exactly 100.
  const raw = shares.map((s) => (s.monthly / total) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const byRemainder = raw
    .map((r, i) => [r - floors[i], i] as const)
    .sort((a, b) => b[0] - a[0]);
  for (const [, i] of byRemainder) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return shares.map((s, i) => ({ ...s, percent: floors[i] }));
}
