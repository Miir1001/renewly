import { describe, expect, it } from '@jest/globals';
import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';

import { revenueCatKey } from './config';
import { ctaTitle, describePurchaseError, describeStatus, describeTrial, NO_PRO, planOptions, planTag, planTerms, proStatus, purchaseHistory } from './plans';

type Intro = { price: number; periodUnit: string; periodNumberOfUnits: number; cycles: number };

function pkg(id: string, price: number, priceString: string, extra: { currency?: string; perMonth?: string; intro?: Intro } = {}) {
  return {
    identifier: id,
    product: {
      identifier: `renewly_pro_${id}`,
      price,
      priceString,
      currencyCode: extra.currency ?? 'USD',
      pricePerMonthString: extra.perMonth ?? null,
      introPrice: extra.intro ? { priceString: '$0.00', period: 'P1W', ...extra.intro } : null,
    },
  } as unknown as PurchasesPackage;
}

const annual = pkg('$rc_annual', 19.99, '$19.99', { perMonth: '$1.67' });
const monthly = pkg('$rc_monthly', 2.99, '$2.99');
const week = { price: 0, periodUnit: 'WEEK', periodNumberOfUnits: 1, cycles: 1 };

function info(pro?: Record<string, unknown>, managementURL: string | null = null) {
  return { entitlements: { active: pro ? { pro_access: pro } : {}, all: {} }, managementURL } as unknown as CustomerInfo;
}

describe('planOptions', () => {
  it('lists annual then monthly with store prices', () => {
    const plans = planOptions({ annual, monthly });
    expect(plans.map((p) => [p.id, p.price, p.note])).toEqual([
      ['annual', '$19.99 / year', '≈ $1.67 / month'],
      ['monthly', '$2.99 / month', 'Billed monthly'],
    ]);
  });

  it('shows the saving against twelve monthly payments, rounded down', () => {
    // 19.99 / 35.88 = 0.557 → 44% saved
    expect(planOptions({ annual, monthly })[0].badge).toBe('Save 44%');
  });

  it('shows no saving when the currencies differ or there is no monthly plan', () => {
    const eur = pkg('$rc_monthly', 2.99, '2,99 €', { currency: 'EUR' });
    expect(planOptions({ annual, monthly: eur })[0].badge).toBeUndefined();
    expect(planOptions({ annual, monthly: null })[0].badge).toBeUndefined();
  });

  it('handles a missing offering or a single plan', () => {
    expect(planOptions(null)).toEqual([]);
    expect(planOptions({ annual: null, monthly }).map((p) => p.id)).toEqual(['monthly']);
  });

  it('offers a free trial only to eligible users', () => {
    const trialAnnual = pkg('$rc_annual', 19.99, '$19.99', { intro: week });
    expect(planOptions({ annual: trialAnnual, monthly })[0].trial).toBe('7-day free trial');
    expect(planOptions({ annual: trialAnnual, monthly }, () => false)[0].trial).toBeUndefined();
    expect(planOptions({ annual: trialAnnual, monthly }, (id) => id === 'renewly_pro_$rc_annual')[0].trial).toBe('7-day free trial');
  });
});

describe('proStatus', () => {
  it('reads only the pro_access entitlement', () => {
    const old = { entitlements: { active: { pro: { willRenew: true } }, all: {} }, managementURL: null } as unknown as CustomerInfo;
    expect(proStatus(old).active).toBe(false);
  });
});

describe('describeTrial', () => {
  const withIntro = (intro: Intro) => pkg('x', 1, '$1', { intro });
  it('names free trials by their length', () => {
    expect(describeTrial(withIntro({ ...week, periodUnit: 'DAY', periodNumberOfUnits: 3 }))).toBe('3-day free trial');
    expect(describeTrial(withIntro({ ...week, periodUnit: 'DAY', periodNumberOfUnits: 14 }))).toBe('14-day free trial');
    expect(describeTrial(withIntro({ ...week, periodNumberOfUnits: 2 }))).toBe('14-day free trial');
    expect(describeTrial(withIntro({ ...week, periodUnit: 'MONTH' }))).toBe('1-month free trial');
  });
  it('ignores paid introductory prices and products without one', () => {
    expect(describeTrial(withIntro({ ...week, price: 0.99 }))).toBeUndefined();
    expect(describeTrial(pkg('x', 1, '$1'))).toBeUndefined();
  });
});

describe('proStatus', () => {
  it('is inactive without the pro entitlement', () => {
    expect(proStatus(info(undefined, 'https://manage'))).toEqual({ ...NO_PRO, managementURL: 'https://manage' });
  });

  it('reads renewal, trial and billing details', () => {
    const s = proStatus(
      info({
        willRenew: false,
        expirationDate: '2027-01-10T08:00:00Z',
        billingIssueDetectedAt: '2027-01-09T08:00:00Z',
        periodType: 'TRIAL',
        store: 'APP_STORE',
        isSandbox: true,
      }),
    );
    expect(s).toMatchObject({ active: true, willRenew: false, billingIssue: true, trial: true, store: 'APP_STORE', sandbox: true });
  });
});

describe('describeStatus', () => {
  const base = { ...NO_PRO, active: true, willRenew: true, expiresAt: '2027-03-15T12:00:00Z' };
  it('describes renewals, cancellations, trials and lifetime access', () => {
    expect(describeStatus(base)).toMatch(/^Renews on .*2027\.$/);
    expect(describeStatus({ ...base, willRenew: false })).toMatch(/^Pro ends on .*2027\. It won’t renew\.$/);
    expect(describeStatus({ ...base, trial: true })).toMatch(/^Your free trial ends on .*, then your plan starts\.$/);
    expect(describeStatus({ ...base, expiresAt: null })).toBe('Thanks for supporting Renewly.');
  });
});

describe('describePurchaseError', () => {
  it('stays quiet when the user cancels', () => {
    expect(describePurchaseError({ code: '1', message: 'cancelled' })).toBeNull();
    expect(describePurchaseError({ userCancelled: true })).toBeNull();
  });
  it('explains common failures', () => {
    expect(describePurchaseError({ code: '20' })).toMatch(/pending/);
    expect(describePurchaseError({ code: '10' })).toMatch(/connection/);
    expect(describePurchaseError({ code: '6' })).toMatch(/Restore purchases/);
  });
  it('falls back to the SDK message, then a generic one', () => {
    expect(describePurchaseError({ code: '99', message: 'Odd failure' })).toBe('Odd failure');
    expect(describePurchaseError(undefined)).toMatch(/Something went wrong/);
  });
});

describe('revenueCatKey', () => {
  const keys = { iosKey: 'appl_x', androidKey: 'goog_x', testKey: 'test_x' };
  it('uses the platform key in a native build', () => {
    expect(revenueCatKey({ os: 'ios', nativeModule: true, ...keys })).toEqual({ key: 'appl_x', simulated: false });
    expect(revenueCatKey({ os: 'android', nativeModule: true, ...keys })).toEqual({ key: 'goog_x', simulated: false });
  });
  it('uses the Test Store key on web, in Expo Go, or when the platform key is missing', () => {
    expect(revenueCatKey({ os: 'web', nativeModule: false, ...keys })).toEqual({ key: 'test_x', simulated: true });
    expect(revenueCatKey({ os: 'ios', nativeModule: false, ...keys })).toEqual({ key: 'test_x', simulated: true });
    expect(revenueCatKey({ os: 'ios', nativeModule: true, testKey: 'test_x' })).toEqual({ key: 'test_x', simulated: true });
  });
  it('is off without a usable key', () => {
    expect(revenueCatKey({ os: 'web', nativeModule: false, iosKey: 'appl_x' })).toBeNull();
    expect(revenueCatKey({ os: 'ios', nativeModule: true, iosKey: '  ', testKey: '' })).toBeNull();
  });
});

describe('plan card wording', () => {
  const trialAnnual = pkg('$rc_annual', 19.99, '$19.99', {
    intro: week,
    perMonth: '$1.67',
  });
  const [annualPlan, monthlyPlan] = planOptions({
    annual: trialAnnual,
    monthly,
  });

  it('shows the trial length and the full renewal price before purchase', () => {
    expect(planTag(annualPlan)).toBe('7 days free');
    expect(planTerms(annualPlan)).toBe('After your 7-day trial, automatically renews at $19.99/year unless cancelled.');
    expect(ctaTitle(annualPlan)).toBe('Start your 7-day free trial');
  });

  it('says plainly that monthly has no trial', () => {
    expect(planTag(monthlyPlan)).toBeUndefined();
    expect(planTerms(monthlyPlan)).toBe('Billed monthly. No free trial.');
    expect(ctaTitle(monthlyPlan)).toBe('Subscribe for $2.99 / month');
  });

  it('falls back to the saving and annual billing for users who already had a trial', () => {
    const [noTrial] = planOptions({ annual: trialAnnual, monthly }, () => false);
    expect(planTag(noTrial)).toBe('Save 44%');
    expect(planTerms(noTrial)).toBe('≈ $1.67 / month, billed annually.');
    expect(ctaTitle(noTrial)).toBe('Subscribe for $19.99 / year');
  });

  it('pluralises other trial lengths', () => {
    expect(planTag({ trial: '1-month free trial' })).toBe('1 month free');
    expect(planTag({ trial: '14-day free trial' })).toBe('14 days free');
  });
});

describe('purchaseHistory', () => {
  const s = (over: Record<string, unknown>) => ({
    productIdentifier: 'renewly_pro_annual',
    purchaseDate: '2026-12-01T00:00:00Z',
    originalPurchaseDate: '2025-12-01T00:00:00Z',
    expiresDate: '2027-12-01T00:00:00Z',
    store: 'APP_STORE',
    isSandbox: false,
    isActive: true,
    willRenew: true,
    periodType: 'NORMAL',
    refundedAt: null,
    billingIssuesDetectedAt: null,
    ...over,
  });
  const info = (...subs: Record<string, unknown>[]) =>
    ({ subscriptionsByProductIdentifier: Object.fromEntries(subs.map((x) => [x.productIdentifier, x])) }) as unknown as CustomerInfo;

  it('lists each product, newest first, with a plain status', () => {
    const h = purchaseHistory(
      info(s({}), s({ productIdentifier: 'renewly_pro_monthly', purchaseDate: '2025-10-01T00:00:00Z', originalPurchaseDate: '2025-10-01T00:00:00Z', isActive: false, willRenew: false })),
    );
    expect(h.map((e) => [e.title, e.status, e.startedAt.slice(0, 10)])).toEqual([
      ['Annual', 'active', '2025-12-01'],
      ['Monthly', 'expired', '2025-10-01'],
    ]);
  });

  it('tells trials, cancellations, billing problems and refunds apart', () => {
    const one = (over: Record<string, unknown>) => purchaseHistory(info(s(over)))[0].status;
    expect(one({ periodType: 'TRIAL' })).toBe('trial');
    expect(one({ willRenew: false })).toBe('cancelled');
    expect(one({ billingIssuesDetectedAt: '2026-12-02T00:00:00Z' })).toBe('billing_issue');
    expect(one({ refundedAt: '2026-12-03T00:00:00Z' })).toBe('refunded');
  });

  it('is empty for someone who never bought Pro', () => {
    expect(purchaseHistory(info())).toEqual([]);
  });
});
