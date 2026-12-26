import type { BillingCycle } from './billing';
import type { ISODate } from './dates';
import type { CurrencyCode } from './money';

export type CategoryId =
  | 'entertainment'
  | 'music'
  | 'productivity'
  | 'ai'
  | 'cloud'
  | 'fitness'
  | 'education'
  | 'news'
  | 'gaming'
  | 'utilities'
  | 'other';

export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';

export interface PricePoint {
  amountMinor: number;
  currency: CurrencyCode;
  /** When the user recorded this price. */
  changedAt: ISODate;
}

export interface PaymentRecord {
  date: ISODate;
  amountMinor: number;
  currency: CurrencyCode;
  /**
   * "expected": Renewly rolled the renewal date forward and assumes a charge happened.
   * "confirmed": the user marked it as paid.
   */
  status: 'expected' | 'confirmed';
}

export interface Subscription {
  id: string;
  name: string;
  serviceId?: string;
  category: CategoryId;
  amountMinor: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  /** Next renewal (or first charge, for a trial). */
  nextDate: ISODate;
  /** Day of month the plan bills on; keeps 31st renewals on month-end. */
  anchorDay: number;
  status: SubscriptionStatus;
  /** When true, `nextDate` is the date the free trial converts to paid. */
  isTrial: boolean;
  paymentMethod?: string;
  notes?: string;
  url?: string;
  cancelUrl?: string;
  /** Days before renewal to remind; 0 = on the day. */
  reminderOffsets: number[];
  priceHistory: PricePoint[];
  payments: PaymentRecord[];
  cancellation?: {
    requestedAt?: ISODate;
    confirmedAt?: ISODate;
  };
  createdAt: string;
  updatedAt: string;
}

export interface Preferences {
  currency: CurrencyCode;
  defaultReminderOffsets: number[];
  reminderHour: number;
  notificationsEnabled: boolean;
  onboarded: boolean;
  /**
   * Cached Pro entitlement (from RevenueCat), so the free-plan limit works offline.
   * In builds without RevenueCat it is a development preview toggle.
   */
  pro: boolean;
  name?: string;
  /** Light, dark, or follow the phone's setting. Kept on this device only (not synced). */
  appearance?: AppearancePreference;
  /** App language; 'system' follows the phone. Kept on this device only (not synced). */
  language?: LanguagePreference;
}

export type LanguagePreference = 'system' | 'en' | 'uz' | 'ru';

export type AppearancePreference = 'system' | 'light' | 'dark';

export const FREE_SUBSCRIPTION_LIMIT = 5;
