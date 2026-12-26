import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Linking, NativeModules, Platform } from 'react-native';
import Purchases, { INTRO_ELIGIBILITY_STATUS, type CustomerInfo, type PurchasesOffering } from 'react-native-purchases';

import { useStore } from '../state/store';
import { refreshServerEntitlement } from '../sync/supabase';
import { revenueCatKey } from './config';
import { canUseFeature, type RenewlyFeature } from './features';
import { describePurchaseError, NO_PRO, planOptions, proStatus, purchaseHistory, type PlanOption, type ProStatus, type PurchaseEntry } from './plans';

const config = revenueCatKey({
  os: Platform.OS,
  nativeModule: !!NativeModules.RNPurchases,
  iosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  androidKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
  testKey: process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY,
});

const STORE_SUBSCRIPTIONS_URL = Platform.select({
  ios: 'https://apps.apple.com/account/subscriptions',
  android: 'https://play.google.com/store/account/subscriptions',
});

export type PurchaseOutcome = { ok: true } | { ok: false; message: string | null };

interface ProContextValue {
  /** Whether Pro can be bought in this build (RevenueCat is configured). */
  available: boolean;
  /** Purchases go to RevenueCat's Test Store, not a real store. */
  simulated: boolean;
  status: ProStatus;
  plans: PlanOption[];
  plansState: 'idle' | 'loading' | 'ready' | 'error';
  loadPlans(): Promise<void>;
  purchase(plan: PlanOption): Promise<PurchaseOutcome>;
  restore(): Promise<PurchaseOutcome & { active?: boolean }>;
  manage(): Promise<void>;
  /** The user's Pro purchases, fresh from RevenueCat. Throws when the store can't be reached. */
  history(): Promise<PurchaseEntry[]>;
}

const ProContext = createContext<ProContextValue | null>(null);

let configured = false;

/** Tests only: lets each test configure the SDK afresh. */
export function resetConfiguredForTests() {
  configured = false;
}

/**
 * Connects Pro to RevenueCat. The store's entitlement is the source of truth;
 * `preferences.pro` caches it so the free-plan limit works offline and at launch.
 * Purchases follow the Renewly account: signing in links them to the account's
 * id, so Pro carries over to the user's other devices.
 */
export function ProProvider({ children }: { children: React.ReactNode }) {
  const { ready, account, preferences, setPreferences, heldBack, syncNow } = useStore();
  // Null until RevenueCat answers; the cached flag stands in until then.
  const [status, setStatus] = useState<ProStatus | null>(null);
  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [eligible, setEligible] = useState<Record<string, boolean>>({});
  const [plansState, setPlansState] = useState<ProContextValue['plansState']>('idle');

  const cachedPro = useRef(preferences.pro);
  useLayoutEffect(() => {
    cachedPro.current = preferences.pro;
  });

  // RevenueCat answers can arrive out of order (e.g. the launch-time fetch
  // finishing after a purchase): never let an older answer replace a newer one.
  const newest = useRef(0);
  const apply = useCallback(
    (info: CustomerInfo, newUser = false) => {
      const at = Date.parse(info.requestDate);
      // A different user's info is never "older" than the last user's.
      if (!newUser && at < newest.current) return;
      if (at) newest.current = at;
      const next = proStatus(info);
      setStatus(next);
      if (cachedPro.current !== next.active) setPreferences({ pro: next.active });
    },
    [setPreferences],
  );

  // Configure once local data has loaded, so the cached flag isn't overwritten by the load.
  useEffect(() => {
    if (!config || !ready) return;
    if (!configured) {
      Purchases.configure({ apiKey: config.key });
      configured = true;
    }
    Purchases.addCustomerInfoUpdateListener(apply);
    Purchases.getCustomerInfo().then(apply, (e) => console.warn('RevenueCat: customer info', e));
    return () => {
      Purchases.removeCustomerInfoUpdateListener(apply);
    };
  }, [ready, apply]);

  // Keep RevenueCat's user in step with the Renewly account. Calls are queued so
  // a quick sign-out and sign-in can't finish out of order.
  const identity = useRef<string | null | undefined>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const userId = account?.userId ?? null;
  // The effect above configures the SDK first: effects run in order.
  const live = !!config && ready;
  useEffect(() => {
    if (!live || identity.current === userId) return;
    identity.current = userId;
    queue.current = queue.current.then(async () => {
      try {
        if (userId) {
          apply((await Purchases.logIn(userId)).customerInfo, true);
        } else if (!(await Purchases.isAnonymous())) {
          apply(await Purchases.logOut(), true);
        }
      } catch (e) {
        console.warn('RevenueCat: switching user', e);
      }
    });
  }, [live, userId, apply]);

  // Tell the server as soon as we know the user has Pro, rather than waiting
  // for RevenueCat's webhook: right after a purchase, at launch (repairs a
  // missed webhook), and when the server has just refused subscriptions over
  // the free plan limit. Then retry the upload.
  const active = !!status?.active;
  const blocked = heldBack > 0;
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (!active || !userId) return;
    const key = `${userId}:${blocked}`;
    if (told.current === key) return;
    told.current = key;
    refreshServerEntitlement().then(
      (pro) => {
        if (pro && blocked) syncNow();
      },
      (e) => console.warn('Could not refresh Pro on the server', e),
    );
  }, [active, userId, blocked, syncNow]);

  const loadPlans = useCallback(async () => {
    if (!config) return;
    setPlansState('loading');
    try {
      const current = (await Purchases.getOfferings()).current;
      // Apple lists a trial even to people who already used one, so ask.
      // Android only returns a trial to eligible users, so it needs no check.
      let elig: Record<string, boolean> = {};
      if (current && Platform.OS === 'ios' && !config.simulated) {
        const ids = current.availablePackages.map((p) => p.product.identifier);
        const res = await Purchases.checkTrialOrIntroductoryPriceEligibility(ids).catch(() => ({}));
        elig = Object.fromEntries(
          ids.map((id) => [id, (res as Record<string, { status: INTRO_ELIGIBILITY_STATUS }>)[id]?.status === INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE]),
        );
      }
      setOffering(current);
      setEligible(elig);
      setPlansState(current ? 'ready' : 'error');
    } catch (e) {
      console.warn('RevenueCat: offerings', e);
      setPlansState('error');
    }
  }, []);

  const plans = useMemo(
    () => planOptions(offering, (id) => (Platform.OS === 'ios' && !config?.simulated ? eligible[id] === true : true)),
    [offering, eligible],
  );

  const purchase = useCallback(
    async (plan: PlanOption): Promise<PurchaseOutcome> => {
      try {
        const { customerInfo } = await Purchases.purchasePackage(plan.pkg);
        apply(customerInfo);
        if (!proStatus(customerInfo).active) {
          return { ok: false, message: 'The purchase went through, but Pro isn’t active yet. Tap “Restore purchases” in a moment.' };
        }
        return { ok: true };
      } catch (e) {
        return { ok: false, message: describePurchaseError(e) };
      }
    },
    [apply],
  );

  const restore = useCallback(async () => {
    try {
      const info = await Purchases.restorePurchases();
      apply(info);
      return { ok: true as const, active: proStatus(info).active };
    } catch (e) {
      return { ok: false as const, message: describePurchaseError(e) };
    }
  }, [apply]);

  const manage = useCallback(async () => {
    const url = status?.managementURL ?? STORE_SUBSCRIPTIONS_URL;
    if (url) await Linking.openURL(url);
  }, [status?.managementURL]);

  const history = useCallback(async () => {
    if (!config) return [];
    const info = await Purchases.getCustomerInfo();
    apply(info);
    return purchaseHistory(info);
  }, [apply]);

  // Without RevenueCat (local development, web) the cached flag is a preview toggle.
  const effective = (config && status) || (preferences.pro ? { ...NO_PRO, active: true } : NO_PRO);

  const value = useMemo<ProContextValue>(
    () => ({
      available: !!config,
      simulated: !!config?.simulated,
      status: effective,
      plans,
      plansState,
      loadPlans,
      purchase,
      restore,
      manage,
      history,
    }),
    // effective is rebuilt from status and preferences.pro each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, preferences.pro, plans, plansState, loadPlans, purchase, restore, manage, history],
  );

  return <ProContext.Provider value={value}>{children}</ProContext.Provider>;
}

export function usePro() {
  const ctx = useContext(ProContext);
  if (!ctx) throw new Error('usePro must be used inside ProProvider');
  return ctx;
}

/** Whether a feature is unlocked for this user. For the interface only; the server enforces it too. */
export function useFeatureAccess(): (feature: RenewlyFeature) => boolean {
  const active = usePro().status.active;
  return useCallback((feature: RenewlyFeature) => canUseFeature(feature, { proActive: active }), [active]);
}
