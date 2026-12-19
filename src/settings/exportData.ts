/**
 * The files "Export My Data" produces, built from the user's own records.
 * Pure functions: the file writing and sharing live in ./files.ts.
 */
import { getCategory } from '../data/categories';
import { buildInsights, forecast, primaryTotals } from '../lib/analytics';
import { convertedCurrencies, type Rates, toReporting } from '../lib/fx';
import { annualEquivalent, describeCycle, monthlyEquivalent } from '../lib/billing';
import { formatDate, type ISODate } from '../lib/dates';
import { type CurrencyCode, formatMoney, toInputString } from '../lib/money';
import type { Subscription } from '../lib/types';

const CSV_COLUMNS = [
  'Name',
  'Category',
  'Status',
  'Amount',
  'Currency',
  'Billing cycle',
  'Next renewal',
  'Free trial',
  'Monthly equivalent',
  'Yearly equivalent',
  'Payment method',
  'Notes',
  'Added',
] as const;

/** Quotes a CSV field when needed, and defuses spreadsheet formulas (=, +, -, @). */
export function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Every subscription as CSV, amounts in each subscription's own currency (nothing converted). */
export function subscriptionsCSV(subs: Subscription[]): string {
  const rows = [...subs]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => [
      s.name,
      getCategory(s.category).name,
      s.status,
      toInputString(s.amountMinor, s.currency),
      s.currency,
      describeCycle(s.cycle),
      s.status === 'active' ? s.nextDate : '',
      s.isTrial ? 'yes' : 'no',
      toInputString(monthlyEquivalent(s.amountMinor, s.cycle), s.currency),
      toInputString(annualEquivalent(s.amountMinor, s.cycle), s.currency),
      s.paymentMethod ?? '',
      s.notes ?? '',
      s.createdAt.slice(0, 10),
    ]);
  // A byte-order mark so Excel reads UTF-8 names (e.g. "Oʻzbek", "Русский") correctly.
  return '\uFEFF' + [CSV_COLUMNS as readonly string[], ...rows].map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

const escapeHTML = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** A printable report (HTML, turned into a PDF on the device): totals, forecast, list and suggestions. */
export function reportHTML(subs: Subscription[], currency: CurrencyCode, today: ISODate, name?: string, rates: Rates | null = null): string {
  // Totals and suggestions on converted amounts; the table keeps each subscription's own price.
  const reported = toReporting(subs, currency, rates);
  const converted = convertedCurrencies(reported);
  const { primary, others } = primaryTotals(reported, currency);
  const ahead = [3, 6, 12].map((n) => forecast(reported, currency, today, n));
  const active = subs.filter((s) => s.status === 'active').sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const insights = buildInsights(reported, currency, today);
  const day = (d: ISODate) => formatDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
  const money = (m: number, c: CurrencyCode = currency) => escapeHTML(formatMoney(m, c));
  const rows = active
    .map(
      (s) => `<tr><td>${escapeHTML(s.name)}${s.isTrial ? ' <span class="tag">trial</span>' : ''}</td><td>${escapeHTML(getCategory(s.category).name)}</td>` +
        `<td>${escapeHTML(describeCycle(s.cycle))}</td><td class="num">${money(s.amountMinor, s.currency)}</td><td>${day(s.nextDate)}</td></tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Renewly report</title><style>
body{font-family:-apple-system,system-ui,Roboto,sans-serif;color:#17191D;margin:32px;font-size:12px}
h1{font-size:22px;margin:0}h2{font-size:14px;margin:24px 0 8px}.muted{color:#777F8B}
.stats{display:flex;gap:24px;margin-top:16px}.stat b{display:block;font-size:18px}
table{width:100%;border-collapse:collapse}td,th{padding:6px 4px;border-bottom:1px solid #E6E8EC;text-align:left}
th{color:#777F8B;font-weight:500}.num{text-align:right;font-variant-numeric:tabular-nums}.tag{color:#E5A33B}
li{margin-bottom:4px}</style></head><body>
<h1>Renewly report${name ? ` for ${escapeHTML(name)}` : ''}</h1><div class="muted">${day(today)} · amounts in ${escapeHTML(currency)}</div>
<div class="stats"><div class="stat"><b>${money(primary.monthly)}</b><span class="muted">per month</span></div>
<div class="stat"><b>${money(primary.annual)}</b><span class="muted">per year</span></div>
<div class="stat"><b>${primary.count}</b><span class="muted">active</span></div></div>
${others.length ? `<p class="muted">Also ${others.map((o) => `${money(o.monthly, o.currency)}/month in ${escapeHTML(o.currency)}`).join(', ')} (no exchange rate yet, not converted).</p>` : ''}
${converted.length && rates ? `<p class="muted">≈ Includes ${escapeHTML(converted.join(', '))} converted to ${escapeHTML(currency)} at rates from ${day(rates.date)}.</p>` : ''}
<h2>Forecast</h2><div class="stats">${ahead.map((f) => `<div class="stat"><b>${money(f.total)}</b><span class="muted">next ${f.months} months</span></div>`).join('')}</div>
<h2>Active subscriptions</h2>${active.length ? `<table><tr><th>Name</th><th>Category</th><th>Billing</th><th class="num">Price</th><th>Next renewal</th></tr>${rows}</table>` : '<p class="muted">None.</p>'}
${insights.length ? `<h2>Worth a look</h2><ul>${insights.map((i) => `<li><b>${escapeHTML(i.title)}</b>. ${escapeHTML(i.body)}</li>`).join('')}</ul>` : ''}
<p class="muted" style="margin-top:24px">Based only on what was entered in Renewly.</p></body></html>`;
}

/** e.g. "renewly-subscriptions-2026-12-19.csv" */
export function exportFileName(kind: 'subscriptions' | 'report' | 'backup', today: ISODate, ext: 'csv' | 'pdf' | 'json') {
  return `renewly-${kind}-${today}.${ext}`;
}
