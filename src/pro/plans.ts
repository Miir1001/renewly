import { formatDate, todayISO } from '../lib/dates';
import type { CustomerInfo, PurchasesError, PurchasesOffering, PurchasesPackage } from 'react-native-purchases';

/**
 * The entitlement that unlocks Pro, as named in the RevenueCat dashboard.
 * Both products (renewly_pro_monthly, renewly_pro_annual) are attached to it.
 */
export const ENTITLEMENT_ID = 'pro_access';

export interface ProStatus {
  active: boolean;
  /** False once the user has turned off auto-renew. */
  willRenew: boolean;
  /** ISO timestamp; null for lifetime access. */
  expiresAt: string | null;
  /** The store could not charge the last renewal (grace period or retry). */
  billingIssue: boolean;
  trial: boolean;
  store: string | null;
  sandbox: boolean;
  managementURL: string | null;
}

export const NO_PRO: ProStatus = {
  active: false,
  willRenew: false,
  expiresAt: null,
  billingIssue: false,
  trial: false,
  store: null,
  sandbox: false,
  managementURL: null,
};

export function proStatus(info: Pick<CustomerInfo, 'entitlements' | 'managementURL'>): ProStatus {
  const e = info.entitlements.active[ENTITLEMENT_ID];
  if (!e) return { ...NO_PRO, managementURL: info.managementURL };
  return {
    active: true,
    willRenew: e.willRenew,
    expiresAt: e.expirationDate,
    billingIssue: e.billingIssueDetectedAt != null,
    trial: e.periodType === 'TRIAL',
    store: e.store,
    sandbox: e.isSandbox,
    managementURL: info.managementURL,
  };
}

/** One line about an active Pro subscription, e.g. "Renews on 17 December 2027." */
export function describeStatus(s: ProStatus) {
  if (!s.expiresAt) return 'Thanks for supporting Renewly.';
  const day = formatDate(todayISO(new Date(s.expiresAt)), { day: 'numeric', month: 'long', year: 'numeric' });
  if (s.trial) return s.willRenew ? `Your free trial ends on ${day}, then your plan starts.` : `Your free trial ends on ${day}.`;
  return s.willRenew ? `Renews on ${day}.` : `Pro ends on ${day}. It won’t renew.`;
}

export interface PlanOption {
  id: 'annual' | 'monthly';
  pkg: PurchasesPackage;
  title: string;
  /** Localized store price with its period, e.g. "$19.99 / year". */
  price: string;
  note?: string;
  badge?: string;
  /** e.g. "7-day free trial", when the user is eligible for one. */
  trial?: string;
}

/** The plan card's tag: "7 days free" for a trial, else the saving (e.g. "Save 44%"). */
export function planTag(plan: Pick<PlanOption, 'trial' | 'badge'>): string | undefined {
  const m = plan.trial?.match(/^(\d+)-(day|month|year) free trial$/);
  if (!m) return plan.badge;
  const n = Number(m[1]);
  return `${n} ${m[2]}${n === 1 ? '' : 's'} free`;
}

/** The renewal terms shown on the plan card, in full, next to the price. */
export function planTerms(plan: Pick<PlanOption, 'id' | 'trial' | 'price' | 'note'>): string {
  const price = plan.price.replace(' / ', '/');
  if (plan.trial) return `After your ${plan.trial.replace(' free trial', '')} trial, automatically renews at ${price} unless cancelled.`;
  if (plan.id === 'annual') return plan.note ? `${plan.note}, billed annually.` : 'Billed annually.';
  return 'Billed monthly. No free trial.';
}

/** "Start your 7-day free trial", or "Subscribe for $2.99 / month". */
export function ctaTitle(plan: Pick<PlanOption, 'trial' | 'price'>): string {
  return plan.trial ? `Start your ${plan.trial}` : `Subscribe for ${plan.price}`;
}

/**
 * The yearly and monthly plans of an offering, with prices exactly as the
 * store localizes them. Never hard-code prices: they differ by country.
 */
export function planOptions(
  offering: Pick<PurchasesOffering, 'annual' | 'monthly'> | null,
  /** Whether the user can still get the product's free trial (Apple lists trials even to users who used one). */
  trialEligible: (productId: string) => boolean = () => true,
): PlanOption[] {
  if (!offering) return [];
  const plans: PlanOption[] = [];
  const { annual, monthly } = offering;
  if (annual) {
    const p = annual.product;
    const saving =
      monthly && monthly.product.currencyCode === p.currencyCode && monthly.product.price > 0
        ? Math.floor((1 - p.price / (monthly.product.price * 12)) * 100)
        : 0;
    plans.push({
      id: 'annual',
      pkg: annual,
      title: 'Annual',
      price: `${p.priceString} / year`,
      note: p.pricePerMonthString ? `≈ ${p.pricePerMonthString} / month` : undefined,
      badge: saving >= 5 ? `Save ${saving}%` : undefined,
      trial: trialEligible(p.identifier) ? describeTrial(annual) : undefined,
    });
  }
  if (monthly) {
    plans.push({
      id: 'monthly',
      pkg: monthly,
      title: 'Monthly',
      price: `${monthly.product.priceString} / month`,
      note: 'Billed monthly',
      trial: trialEligible(monthly.product.identifier) ? describeTrial(monthly) : undefined,
    });
  }
  return plans;
}

const UNIT_NAMES: Record<string, string> = { DAY: 'day', WEEK: 'week', MONTH: 'month', YEAR: 'year' };

/** "7-day free trial" for a free introductory offer; undefined for paid or no offers. */
export function describeTrial(pkg: Pick<PurchasesPackage, 'product'>): string | undefined {
  const intro = pkg.product.introPrice;
  if (!intro || intro.price !== 0) return undefined;
  const unit = UNIT_NAMES[intro.periodUnit];
  if (!unit) return undefined;
  const n = intro.periodNumberOfUnits * Math.max(1, intro.cycles);
  // Stores may model a 7-day trial as one week; say it in days, as the paywall copy does.
  if (unit === 'week') return `${n * 7}-day free trial`;
  return `${n}-${unit} free trial`;
}

const CODE = {
  cancelled: '1',
  storeProblem: '2',
  notAllowed: '3',
  alreadyPurchased: '6',
  network: '10',
  pending: '20',
} as const;

/**
 * A message for a failed purchase or restore, or null when the user simply
 * cancelled and nothing should be shown.
 */
export function describePurchaseError(err: unknown): string | null {
  const e = err as Partial<PurchasesError> | null;
  const code = e?.code != null ? String(e.code) : undefined;
  if (code === CODE.cancelled || e?.userCancelled) return null;
  switch (code) {
    case CODE.pending:
      return 'Your payment is pending approval. Pro unlocks as soon as the store confirms it.';
    case CODE.network:
      return 'Couldn’t reach the store. Check your connection and try again.';
    case CODE.alreadyPurchased:
      return 'This account already has Pro. Tap “Restore purchases” to unlock it here.';
    case CODE.notAllowed:
      return 'Purchases aren’t allowed on this device. Check Screen Time or parental controls.';
    case CODE.storeProblem:
      return 'The store had a problem processing this. Please try again in a moment.';
  }
  return e?.message || 'Something went wrong. Please try again.';
}

export interface PurchaseEntry {
  productId: string;
  /** "Annual", "Monthly", or the product id for anything else. */
  title: string;
  /** When this subscription first started. */
  startedAt: string;
  /** Start of the current or last billing period. */
  periodStartedAt: string;
  expiresAt: string | null;
  status: 'trial' | 'active' | 'cancelled' | 'billing_issue' | 'refunded' | 'expired';
  store: string;
  sandbox: boolean;
}

/**
 * The user's Renewly Pro purchases from RevenueCat's customer info, newest first:
 * one entry per product, with when it started and its latest period. The store
 * keeps the full receipt history (Apple and Google send receipts by email).
 */
export function purchaseHistory(info: Pick<CustomerInfo, 'subscriptionsByProductIdentifier'>): PurchaseEntry[] {
  return Object.values(info.subscriptionsByProductIdentifier ?? {})
    .map((s) => {
      const id = s.productIdentifier;
      const title = /annual|year/i.test(id) ? 'Annual' : /month/i.test(id) ? 'Monthly' : id;
      const status: PurchaseEntry['status'] = s.refundedAt
        ? 'refunded'
        : !s.isActive
          ? 'expired'
          : s.billingIssuesDetectedAt
            ? 'billing_issue'
            : s.periodType === 'TRIAL'
              ? 'trial'
              : s.willRenew
                ? 'active'
                : 'cancelled';
      return {
        productId: id,
        title,
        startedAt: s.originalPurchaseDate ?? s.purchaseDate,
        periodStartedAt: s.purchaseDate,
        expiresAt: s.expiresDate,
        status,
        store: s.store,
        sandbox: s.isSandbox,
      };
    })
    .sort((a, b) => b.periodStartedAt.localeCompare(a.periodStartedAt));
}
