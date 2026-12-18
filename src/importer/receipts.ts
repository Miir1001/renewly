import { CATALOG, type CatalogService } from "../data/catalog";
import { advance, anchorDayOf, type BillingCycle } from "../lib/billing";
import {
  addDays,
  compareISO,
  type ISODate,
  isValidISODate,
  toISODate,
} from "../lib/dates";
import { type CurrencyCode, currencyDecimals } from "../lib/money";
import type { CategoryId, Subscription } from "../lib/types";

/**
 * Finds subscriptions in receipt emails. Everything here is pure: the Gmail
 * client (gmail.ts) fetches the emails and hands their text in.
 *
 * Receipts come in many layouts and languages. These parsers read the
 * English-language receipts of Apple, Google Play and the services in
 * KNOWN_SENDERS, and anything they find is shown to the user to confirm
 * before it is added.
 */

export interface ReceiptEmail {
  id: string;
  from: string;
  subject: string;
  /** The day the email arrived (local date). */
  date: ISODate;
  /** Plain text of the body (HTML already converted). */
  text: string;
}

export type ReceiptSource = "apple" | "google-play" | "email";

/** One subscription charge read from one email. */
export interface Finding {
  name: string;
  serviceId?: string;
  amountMinor: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  /** The renewal date printed on the receipt, if any. */
  renewsOn?: ISODate;
  chargedOn: ISODate;
  source: ReceiptSource;
  emailId: string;
}

/** A subscription to offer the user, merged from all its receipts. */
export interface Candidate {
  key: string;
  name: string;
  serviceId?: string;
  category: CategoryId;
  color?: string;
  amountMinor: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  /** Upcoming renewal, today or later. */
  nextDate: ISODate;
  lastChargedOn: ISODate;
  source: ReceiptSource;
  /** Read from a service's own email (less structured than a store receipt): check the price. */
  checkPrice: boolean;
  /** No receipt for longer than one billing cycle: it may have been cancelled. */
  mayHaveEnded: boolean;
  /** Already in Renewly (matched by service or name). */
  existingId?: string;
  receipts: number;
}

export const APPLE_SENDER = "no_reply@email.apple.com";
export const GOOGLE_PLAY_SENDER = "googleplay-noreply@google.com";

/** Billing emails of services in the catalog, by the domain they send from. */
export const KNOWN_SENDERS: Record<string, string> = {
  "netflix.com": "netflix",
  "spotify.com": "spotify",
  "openai.com": "chatgpt",
  "anthropic.com": "claude",
  "adobe.com": "adobe-cc",
  "microsoft.com": "microsoft-365",
  "notion.so": "notion",
  "figma.com": "figma",
  "canva.com": "canva",
  "github.com": "github-copilot",
  "dropbox.com": "dropbox",
  "disneyplus.com": "disney-plus",
  "audible.com": "audible",
  "duolingo.com": "duolingo",
  "medium.com": "medium",
  "1password.com": "1password",
  "strava.com": "strava",
  "midjourney.com": "midjourney",
  "coursera.org": "coursera",
  "max.com": "max",
};

/** The Gmail search for all of the above: only billing emails from the last 13 months. */
export function receiptQuery(): string {
  const senders = [
    APPLE_SENDER,
    GOOGLE_PLAY_SENDER,
    ...Object.keys(KNOWN_SENDERS),
  ]
    .map((s) => `from:${s}`)
    .join(" OR ");
  return `(${senders}) subject:(receipt OR invoice OR payment OR renewal OR renewed OR billing OR subscription OR order) newer_than:13m -in:spam -in:trash`;
}

// ---------------------------------------------------------------------------
// Text helpers

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
  "#160": " ",
  euro: "€",
  pound: "£",
  yen: "¥",
};

/** HTML to text with one line per block, enough for receipts. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d|table|td|th)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code =
          e[1] === "x" || e[1] === "X"
            ? parseInt(e.slice(2), 16)
            : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code !== 160
          ? String.fromCodePoint(code)
          : " ";
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t\u00a0]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

const lines = (text: string) =>
  text
    .split(/\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

function ymd(y: number, m: number, d: number): ISODate | undefined {
  const iso = toISODate({ y, m, d });
  return y >= 2000 && y <= 2100 && isValidISODate(iso) ? iso : undefined;
}

/** Reads "20 Jan 2027", "January 20, 2027", "2027-01-20" or "20.01.2027". */
export function parseLooseDate(s: string): ISODate | undefined {
  let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = s.match(/\b(\d{1,2})\.?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/);
  if (m && MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) >= 0)
    return ymd(
      +m[3],
      MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1,
      +m[1],
    );
  m = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (m && MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) >= 0)
    return ymd(
      +m[3],
      MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1,
      +m[2],
    );
  m = s.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);
  if (m) return ymd(+m[3], +m[2], +m[1]);
  return undefined;
}

const DOLLARS = ["USD", "CAD", "AUD", "NZD", "SGD", "HKD", "MXN"];
const SYMBOLS: [RegExp, (fallback: CurrencyCode) => CurrencyCode][] = [
  [/^US\$$/, () => "USD"],
  [/^CA\$$/, () => "CAD"],
  [/^A\$$/, () => "AUD"],
  [/^NZ\$$/, () => "NZD"],
  [/^S\$$/, () => "SGD"],
  [/^HK\$$/, () => "HKD"],
  [/^R\$$/, () => "BRL"],
  [/^\$$/, (f) => (DOLLARS.includes(f) ? f : "USD")],
  [/^€$/, () => "EUR"],
  [/^£$/, () => "GBP"],
  [/^¥$/, (f) => (f === "CNY" ? "CNY" : "JPY")],
  [/^₹$/, () => "INR"],
  [/^₩$/, () => "KRW"],
  [/^₽$/, () => "RUB"],
  [/^₺$/, () => "TRY"],
  [/^zł$/i, () => "PLN"],
  [/^(so['’]?m|сум)$/i, () => "UZS"],
  [/^[A-Z]{3}$/, () => ""],
];

const CURRENCY_TOKEN = String.raw`(?:US\$|CA\$|A\$|NZ\$|S\$|HK\$|R\$|\$|€|£|¥|₹|₩|₽|₺|zł|so['’]?m|сум|\b[A-Z]{3}\b)`;
const NUMBER = String.raw`(\d{1,3}(?:[ ,.\u00a0]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
const MONEY = new RegExp(
  `(${CURRENCY_TOKEN})\\s?${NUMBER}|${NUMBER}\\s?(${CURRENCY_TOKEN})`,
);

function currencyOf(
  token: string,
  fallback: CurrencyCode,
): CurrencyCode | undefined {
  for (const [re, to] of SYMBOLS)
    if (re.test(token)) return to(fallback) || token;
  return undefined;
}

function toMinor(num: string, currency: CurrencyCode): number | undefined {
  const s = num.replace(/[\s\u00a0]/g, "");
  const lastSep = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  let whole = s;
  let frac = "";
  // A separator followed by 1-2 digits at the end is the decimal point; any others group thousands.
  if (lastSep >= 0 && s.length - lastSep - 1 <= 2) {
    whole = s.slice(0, lastSep);
    frac = s.slice(lastSep + 1);
  }
  whole = whole.replace(/[.,]/g, "");
  const d = currencyDecimals(currency);
  const minor =
    Number(whole) * 10 ** d + (d ? Number((frac + "00").slice(0, d)) : 0);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : undefined;
}

/** The first amount of money in `s`, e.g. "$13.99", "13,99 €" or "USD 4.99". */
export function parseMoney(
  s: string,
  fallback: CurrencyCode,
): { amountMinor: number; currency: CurrencyCode } | undefined {
  const m = s.match(MONEY);
  if (!m) return undefined;
  const [token, num] = m[1] ? [m[1], m[2]] : [m[4], m[3]];
  const currency = currencyOf(token, fallback);
  if (!currency) return undefined;
  const amountMinor = toMinor(num, currency);
  return amountMinor ? { amountMinor, currency } : undefined;
}

/** "(Monthly)", "(1 Year)", "/month", "per year", "every 3 months"… */
export function parseCycle(s: string): BillingCycle | undefined {
  const t = s.toLowerCase();
  let m = t.match(/\b(\d+)\s*(week|month|year)s?\b/);
  if (m && /\(|every|per|\//.test(t))
    return { unit: m[2] as BillingCycle["unit"], count: Math.max(1, +m[1]) };
  if (/\bweekly\b|\/\s?week\b|\bper week\b|\bevery week\b|\(1 week\)/.test(t))
    return { unit: "week", count: 1 };
  if (
    /\bmonthly\b|\/\s?mo(nth)?\b|\bper month\b|\bevery month\b|\ba month\b/.test(
      t,
    )
  )
    return { unit: "month", count: 1 };
  if (
    /\b(yearly|annual|annually)\b|\/\s?y(ea)?r\b|\bper year\b|\bevery year\b|\ba year\b/.test(
      t,
    )
  )
    return { unit: "year", count: 1 };
  m = t.match(/\b(quarterly)\b/);
  if (m) return { unit: "month", count: 3 };
  return undefined;
}

// ---------------------------------------------------------------------------
// Service matching

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, " ")
    .trim();

/** The catalog service a receipt line most likely refers to. */
export function matchService(
  name: string,
  catalog: CatalogService[] = CATALOG,
): CatalogService | undefined {
  const n = ` ${norm(name)} `;
  // The longest catalog name contained in the text wins ("YouTube Music" over "YouTube Premium" for "YouTube Music Premium").
  const byName = catalog
    .filter((s) => n.includes(` ${norm(s.name)} `))
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (byName) return byName;
  // Otherwise the brand: the catalog name's first word ("Spotify" for "Spotify Premium Individual").
  return catalog.find((s) => {
    const brand = norm(s.name).split(" ")[0];
    return brand.length >= 4 && n.includes(` ${brand} `);
  });
}

// ---------------------------------------------------------------------------
// Parsers

const DEFAULT_CYCLE: BillingCycle = { unit: "month", count: 1 };

/**
 * Apple receipts list each subscription as the app, then the plan with its
 * period, then "Renews <date>", with the price nearby:
 *
 *   Spotify: Music and Podcasts
 *   Spotify Premium (Monthly)
 *   Renews 20 January 2027
 *   $11.99
 */
export function parseAppleReceipt(
  email: ReceiptEmail,
  fallback: CurrencyCode,
): Finding[] {
  const ls = lines(email.text);
  const out: Finding[] = [];
  ls.forEach((line, i) => {
    const renew = line.match(/^Renews(?: on)?:?\s+(.+)$/i);
    if (!renew) return;
    const renewsOn = parseLooseDate(renew[1]);
    // The plan line, with its period in brackets, just above.
    let planIdx = -1;
    for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
      if (
        /\(.+\)\s*$/.test(ls[j]) &&
        parseCycle(ls[j].match(/\(([^()]+)\)\s*$/)![0])
      ) {
        planIdx = j;
        break;
      }
    }
    if (planIdx < 0) return;
    const plan = ls[planIdx];
    const cycle =
      parseCycle(plan.match(/\(([^()]+)\)\s*$/)![0]) ?? DEFAULT_CYCLE;
    const planName = plan.replace(/\s*\([^()]+\)\s*$/, "").trim();
    const above = planIdx > 0 ? ls[planIdx - 1] : "";
    const isAppLine =
      above &&
      !parseMoney(above, fallback) &&
      !/^(renews|report|order|document|date|billed|apple|app store|subscriptions?$)/i.test(
        above,
      );
    const app = isAppLine ? above.split(/[:–—-]/)[0].trim() : "";
    // "Premium" on its own means little: prefix the app's name.
    const name =
      app && !norm(planName).includes(norm(app).split(" ")[0])
        ? `${app} ${planName}`
        : planName || app;
    // The price: below the renewal line, else on the plan line or between.
    let money: ReturnType<typeof parseMoney>;
    for (const j of [i + 1, i + 2, i + 3, i + 4, planIdx, i]) {
      if (j < ls.length && !/^(sub)?total|tax|vat/i.test(ls[j]))
        money = parseMoney(ls[j], fallback);
      if (money) break;
    }
    if (!money || !name) return;
    out.push({
      name,
      serviceId: matchService(`${name} ${app}`)?.id,
      ...money,
      cycle,
      renewsOn,
      chargedOn: email.date,
      source: "apple",
      emailId: email.id,
    });
  });
  return out;
}

/**
 * Google Play receipts put each item and its recurring price on one line:
 *
 *   YouTube Premium (YouTube)   $13.99/month
 */
export function parseGooglePlayReceipt(
  email: ReceiptEmail,
  fallback: CurrencyCode,
): Finding[] {
  const out: Finding[] = [];
  const ls = lines(email.text);
  const orderDate =
    ls
      .map((l) => (/^order date/i.test(l) ? parseLooseDate(l) : undefined))
      .find(Boolean) ?? email.date;
  ls.forEach((line, i) => {
    const money = parseMoney(line, fallback);
    // A recurring price: "/month", "per year"… on the line or the next one.
    const cycle = money
      ? (parseCycle(line) ??
        (/subscription/i.test(ls[i + 1] ?? "")
          ? parseCycle(ls[i + 1])
          : undefined))
      : undefined;
    if (!money || !cycle || /^(total|subtotal|tax)/i.test(line)) return;
    const before = line.slice(0, line.search(MONEY)).trim();
    const nameLine = before || ls[i - 1] || "";
    const name = nameLine
      .replace(/\s*\(([^()]+)\)\s*$/, "")
      .replace(/^item\s*/i, "")
      .trim();
    if (!name || /^price$/i.test(name)) return;
    const app = nameLine.match(/\(([^()]+)\)\s*$/)?.[1] ?? "";
    out.push({
      name,
      serviceId: matchService(`${name} ${app}`)?.id,
      ...money,
      cycle,
      chargedOn: orderDate,
      source: "google-play",
      emailId: email.id,
    });
  });
  return out;
}

const BILLING_WORDS =
  /\b(total|amount|charged|paid|payment|price|billed|plan)\b/i;

/** A service's own receipt: the service comes from the sender, the price from the line that mentions a total or charge. */
export function parseServiceReceipt(
  email: ReceiptEmail,
  fallback: CurrencyCode,
  catalog: CatalogService[] = CATALOG,
): Finding[] {
  const domain = email.from.toLowerCase().match(/@([a-z0-9.-]+)/)?.[1] ?? "";
  const key = Object.keys(KNOWN_SENDERS).find(
    (d) => domain === d || domain.endsWith(`.${d}`),
  );
  const service = key
    ? catalog.find((s) => s.id === KNOWN_SENDERS[key])
    : undefined;
  if (!service) return [];
  const ls = lines(email.text);
  let money: ReturnType<typeof parseMoney>;
  for (const [i, l] of ls.entries()) {
    if (!BILLING_WORDS.test(l) || /\b(tax|vat|discount|credit)\b/i.test(l))
      continue;
    money = parseMoney(l, fallback) ?? parseMoney(ls[i + 1] ?? "", fallback);
    if (money) break;
  }
  if (!money) return [];
  const cycle = parseCycle(`${email.subject}\n${email.text}`) ?? DEFAULT_CYCLE;
  return [
    {
      name: service.name,
      serviceId: service.id,
      ...money,
      cycle,
      chargedOn: email.date,
      source: "email",
      emailId: email.id,
    },
  ];
}

export function parseReceipt(
  email: ReceiptEmail,
  fallback: CurrencyCode,
): Finding[] {
  const from = email.from.toLowerCase();
  if (from.includes(APPLE_SENDER)) return parseAppleReceipt(email, fallback);
  if (from.includes(GOOGLE_PLAY_SENDER))
    return parseGooglePlayReceipt(email, fallback);
  return parseServiceReceipt(email, fallback);
}

// ---------------------------------------------------------------------------
// Merging

/** The next renewal on or after today, rolling an old renewal date forward one cycle at a time. */
function nextOnOrAfter(
  date: ISODate,
  cycle: BillingCycle,
  today: ISODate,
): ISODate {
  const anchor = anchorDayOf(date);
  let d = date;
  for (let i = 0; i < 400 && compareISO(d, today) < 0; i++)
    d = advance(d, cycle, anchor);
  return d;
}

/**
 * One candidate per subscription, from its newest receipt. Matches existing
 * subscriptions by service, else by name, so nothing is added twice.
 */
export function mergeFindings(
  findings: Finding[],
  existing: Subscription[],
  today: ISODate,
  catalog: CatalogService[] = CATALOG,
): Candidate[] {
  const groups = new Map<string, Finding[]>();
  for (const f of findings) {
    const key = f.serviceId ?? `name:${norm(f.name)}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const live = existing.filter((s) => s.status !== "cancelled");
  const out: Candidate[] = [];
  for (const [key, list] of groups) {
    const newest = [...list].sort(
      (a, b) =>
        compareISO(b.chargedOn, a.chargedOn) ||
        (b.renewsOn && a.renewsOn ? compareISO(b.renewsOn, a.renewsOn) : 0),
    )[0];
    const service = catalog.find((s) => s.id === newest.serviceId);
    const due =
      newest.renewsOn ??
      advance(newest.chargedOn, newest.cycle, anchorDayOf(newest.chargedOn));
    // A week's grace for receipts that arrive late.
    const mayHaveEnded = compareISO(addDays(due, 7), today) < 0;
    const match = live.find(
      (s) =>
        (newest.serviceId && s.serviceId === newest.serviceId) ||
        norm(s.name) === norm(newest.name),
    );
    out.push({
      key,
      name: newest.name,
      serviceId: newest.serviceId,
      category: service?.category ?? "other",
      color: service?.color,
      amountMinor: newest.amountMinor,
      currency: newest.currency,
      cycle: newest.cycle,
      nextDate: nextOnOrAfter(due, newest.cycle, today),
      lastChargedOn: newest.chargedOn,
      source: newest.source,
      checkPrice: newest.source === "email",
      mayHaveEnded,
      existingId: match?.id,
      receipts: list.length,
    });
  }
  // New and current first, then those that may have ended, then those already in Renewly.
  const rank = (c: Candidate) => (c.existingId ? 2 : c.mayHaveEnded ? 1 : 0);
  return out.sort(
    (a, b) => rank(a) - rank(b) || compareISO(a.nextDate, b.nextDate),
  );
}
