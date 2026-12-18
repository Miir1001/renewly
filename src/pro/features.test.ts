import { describe, expect, it } from '@jest/globals';

import {
  canAddSubscription,
  canUseFeature,
  FEATURE_ACCESS,
  FREE_LIMITS,
  paywallCopy,
  paywallTrigger,
  PRO_LIMITS,
  type RenewlyFeature,
} from './features';

const features = Object.keys(FEATURE_ACCESS) as RenewlyFeature[];

describe('feature access', () => {
  it('unlocks every Pro feature for Pro users and none for free users', () => {
    for (const f of features) {
      expect(canUseFeature(f, { proActive: true })).toBe(true);
      expect(canUseFeature(f, { proActive: false })).toBe(false);
    }
  });

  it('lets free users keep up to 5 subscriptions and Pro users any number', () => {
    expect(canAddSubscription({ proActive: false, subscriptionCount: 4 })).toBe(true);
    expect(canAddSubscription({ proActive: false, subscriptionCount: 5 })).toBe(false);
    expect(canAddSubscription({ proActive: true, subscriptionCount: 500 })).toBe(true);
  });

  it('matches the allowances the database enforces', () => {
    expect(FREE_LIMITS).toEqual({
      subscriptions: 5,
      aiRequestsPerMonth: 0,
      receiptScansPerMonth: 0,
      reportsPerMonth: 0,
    });
    expect(PRO_LIMITS).toEqual({
      subscriptions: Infinity,
      aiRequestsPerMonth: 30,
      receiptScansPerMonth: 10,
      reportsPerMonth: 4,
    });
  });
});

describe('paywall copy', () => {
  it('has a headline for every trigger', () => {
    for (const t of [...features, 'general' as const]) {
      const { title, subtitle } = paywallCopy(t);
      expect(title.length).toBeGreaterThan(10);
      expect(subtitle.length).toBeGreaterThan(10);
    }
  });

  it('speaks to the feature that opened it', () => {
    expect(paywallCopy('ai_advisor').title).toBe('Understand your subscriptions with AI.');
    expect(paywallCopy('receipt_scanner').title).toBe('Stop entering subscriptions manually.');
    expect(paywallCopy('advanced_analytics').title).toBe('See where your money really goes.');
    expect(paywallCopy('spending_forecast').title).toBe('Know what your subscriptions will cost next year.');
    expect(paywallCopy('unlimited_subscriptions').title).toBe('Manage all your subscriptions in one place.');
  });

  it('reads the route parameter safely', () => {
    expect(paywallTrigger('ai_advisor')).toBe('ai_advisor');
    expect(paywallTrigger(['spending_forecast', 'x'])).toBe('spending_forecast');
    expect(paywallTrigger('drop table')).toBe('general');
    expect(paywallTrigger(undefined)).toBe('general');
  });
});
