/**
 * What Renewly Pro unlocks, in one place. Screens ask `canUseFeature` instead
 * of checking Pro themselves, and open the paywall with the feature that was
 * asked for, so its headline matches what the user was trying to do.
 *
 * The app's answer is only for the interface. The server has the final word:
 * the subscription limit and the metered features (AI Advisor, receipt
 * scanning, reports) are enforced in the database from the RevenueCat
 * entitlement (supabase/migrations/*_pro_limit.sql and *_monetization.sql).
 */
import { FREE_SUBSCRIPTION_LIMIT } from '../lib/types';

export type RenewlyFeature =
  | 'unlimited_subscriptions'
  | 'ai_advisor'
  | 'receipt_scanner'
  | 'automatic_detection'
  | 'price_monitoring'
  | 'advanced_analytics'
  | 'financial_reports'
  | 'spending_forecast'
  | 'multi_currency'
  | 'report_export'
  | 'advanced_cloud_backup';

export const FEATURE_ACCESS: Record<RenewlyFeature, 'free' | 'pro'> = {
  unlimited_subscriptions: 'pro',
  ai_advisor: 'pro',
  receipt_scanner: 'pro',
  automatic_detection: 'pro',
  price_monitoring: 'pro',
  advanced_analytics: 'pro',
  financial_reports: 'pro',
  spending_forecast: 'pro',
  multi_currency: 'pro',
  report_export: 'pro',
  advanced_cloud_backup: 'pro',
};

/** Monthly allowances. Keep in step with public.feature_allowance() in the database. */
export const FREE_LIMITS = {
  subscriptions: FREE_SUBSCRIPTION_LIMIT,
  aiRequestsPerMonth: 0,
  receiptScansPerMonth: 0,
  reportsPerMonth: 0,
} as const;

export const PRO_LIMITS = {
  subscriptions: Infinity,
  aiRequestsPerMonth: 30,
  receiptScansPerMonth: 10,
  reportsPerMonth: 4,
} as const;

export interface CustomerAccess {
  /** From RevenueCat's verified customer info (cached offline), never set by the user. */
  proActive: boolean;
  /** Active and paused subscriptions; cancelled ones don't count. */
  subscriptionCount: number;
}

export function canUseFeature(feature: RenewlyFeature, customer: Pick<CustomerAccess, 'proActive'>): boolean {
  return FEATURE_ACCESS[feature] === 'pro' ? customer.proActive : true;
}

export function canAddSubscription(customer: CustomerAccess): boolean {
  return customer.proActive || customer.subscriptionCount < FREE_LIMITS.subscriptions;
}

/** What opened the paywall: a feature, or 'general' (Profile's Upgrade button). */
export type PaywallTrigger = RenewlyFeature | 'general';

const TRIGGERS = new Set<string>([...Object.keys(FEATURE_ACCESS), 'general']);

/** Reads the paywall's `feature` route parameter; anything unknown is 'general'. */
export function paywallTrigger(param: unknown): PaywallTrigger {
  const v = Array.isArray(param) ? param[0] : param;
  return typeof v === 'string' && TRIGGERS.has(v) ? (v as PaywallTrigger) : 'general';
}

/** The paywall's headline and subtitle for what the user was trying to do. */
export function paywallCopy(trigger: PaywallTrigger): {
  title: string;
  subtitle: string;
} {
  switch (trigger) {
    case 'ai_advisor':
      return {
        title: 'Understand your subscriptions with AI.',
        subtitle: 'Ask questions and get answers from your own data.',
      };
    case 'receipt_scanner':
    case 'automatic_detection':
      return {
        title: 'Stop entering subscriptions manually.',
        subtitle: 'Import receipts and let Renewly find what renews.',
      };
    case 'advanced_analytics':
    case 'multi_currency':
      return {
        title: 'See where your money really goes.',
        subtitle: 'Categories, biggest costs and every currency in one view.',
      };
    case 'spending_forecast':
      return {
        title: 'Know what your subscriptions will cost next year.',
        subtitle: 'Forecasts for the next 3, 6 and 12 months, renewals included.',
      };
    case 'price_monitoring':
      return {
        title: 'Catch every price increase.',
        subtitle: 'See what changed and what it adds up to over a year.',
      };
    case 'financial_reports':
    case 'report_export':
      return {
        title: 'Your subscriptions, in one monthly report.',
        subtitle: 'What changed, what’s coming and where you could save.',
      };
    case 'unlimited_subscriptions':
      return {
        title: 'Manage all your subscriptions in one place.',
        subtitle: `The free plan covers ${FREE_LIMITS.subscriptions} subscriptions. Pro has no limit.`,
      };
    case 'advanced_cloud_backup':
    case 'general':
      return {
        title: 'Make every subscription count.',
        subtitle: 'Unlock the intelligence behind your recurring expenses.',
      };
  }
}
