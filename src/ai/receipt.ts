// Turns what the receipt scanner read into a subscription draft the user
// checks before saving. Nothing the scanner couldn't read is made up: those
// fields get a neutral default and are listed in `missing` so the screen can
// point them out.
import { CATALOG } from '../data/catalog';
import { advance, anchorDayOf, type BillingCycle, CYCLE_PRESETS, rollForward } from '../lib/billing';
import { compareISO, type ISODate, isValidISODate } from '../lib/dates';
import { CURRENCIES, currencyDecimals, toInputString } from '../lib/money';
import type { CategoryId } from '../lib/types';

/** As returned by the scan-receipt function. */
export interface ScannedReceipt {
  is_subscription: boolean;
  service_name: string | null;
  amount: number | null;
  currency: string | null;
  billing_cycle: 'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'annual' | 'other' | null;
  charge_date: string | null;
  next_renewal_date: string | null;
  is_trial: boolean | null;
  notes: string | null;
}

export type DraftField = 'name' | 'amount' | 'currency' | 'cycle' | 'date';

export interface ReceiptDraft {
  serviceId?: string;
  name: string;
  category: CategoryId;
  /** As typed in the amount field, e.g. "11.99". */
  amount: string;
  currency: string;
  cycle: BillingCycle;
  nextDate: ISODate;
  isTrial: boolean;
  notes?: string;
  url?: string;
  cancelUrl?: string;
  /** Fields the receipt didn't show; the user should fill them in. */
  missing: DraftField[];
}

const MONTHLY: BillingCycle = { unit: 'month', count: 1 };

function findService(name: string) {
  const n = name.toLowerCase();
  return CATALOG.find((s) => {
    const s1 = s.name.toLowerCase();
    return n === s1 || n.startsWith(`${s1} `) || n.includes(s1) || (n.length >= 4 && s1.startsWith(n));
  });
}

export function receiptToDraft(r: ScannedReceipt, today: ISODate, fallbackCurrency: string): ReceiptDraft {
  const missing: DraftField[] = [];

  const name = (r.service_name ?? '').trim().slice(0, 80);
  if (!name) missing.push('name');
  const service = name ? findService(name) : undefined;

  const code = (r.currency ?? '').trim().toUpperCase();
  const currency = CURRENCIES.some((c) => c.code === code) ? code : fallbackCurrency;
  if (currency !== code) missing.push('currency');

  let amount = '';
  if (typeof r.amount === 'number' && Number.isFinite(r.amount) && r.amount > 0) {
    amount = toInputString(Math.round(r.amount * 10 ** currencyDecimals(currency)), currency);
  } else missing.push('amount');

  const preset = CYCLE_PRESETS.find((p) => p.id === r.billing_cycle);
  const cycle = preset?.cycle ?? MONTHLY;
  if (!preset) missing.push('cycle');

  let nextDate: ISODate;
  const renewal = r.next_renewal_date && isValidISODate(r.next_renewal_date) ? r.next_renewal_date : null;
  const charged = r.charge_date && isValidISODate(r.charge_date) ? r.charge_date : null;
  if (renewal && compareISO(renewal, today) >= 0) nextDate = renewal;
  else if (renewal || charged) {
    // A past renewal date, or the date of this charge: the next one is a cycle after it.
    const base = renewal ?? advance(charged!, cycle, anchorDayOf(charged!));
    nextDate = rollForward(base, cycle, anchorDayOf(renewal ?? charged!), today).nextDate;
  } else {
    nextDate = advance(today, cycle, anchorDayOf(today));
    missing.push('date');
  }

  return {
    serviceId: service?.id,
    name: name || service?.name || '',
    category: service?.category ?? 'other',
    amount,
    currency,
    cycle,
    nextDate,
    isTrial: r.is_trial === true,
    notes: r.notes?.trim().slice(0, 200) || undefined,
    url: service?.website,
    cancelUrl: service?.cancelUrl,
    missing,
  };
}
