import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import React from 'react';

import { ProProvider, resetConfiguredForTests, usePro } from './ProProvider';

type Listener = (info: unknown) => void;

const listeners = new Set<Listener>();
const mockPurchases = {
  configure: jest.fn(),
  addCustomerInfoUpdateListener: jest.fn((l: Listener) => void listeners.add(l)),
  removeCustomerInfoUpdateListener: jest.fn((l: Listener) => listeners.delete(l)),
  getCustomerInfo: jest.fn<() => Promise<unknown>>(),
  logIn: jest.fn<(id: string) => Promise<unknown>>(),
  logOut: jest.fn<() => Promise<unknown>>(),
  isAnonymous: jest.fn<() => Promise<boolean>>(),
  getOfferings: jest.fn<() => Promise<unknown>>(),
  checkTrialOrIntroductoryPriceEligibility: jest.fn<() => Promise<unknown>>(),
  purchasePackage: jest.fn<(p: unknown) => Promise<unknown>>(),
  restorePurchases: jest.fn<() => Promise<unknown>>(),
};

// Getters: imports are hoisted above these consts, so read them lazily.
jest.mock('react-native-purchases', () => ({
  __esModule: true,
  get default() {
    return mockPurchases;
  },
  INTRO_ELIGIBILITY_STATUS: { INTRO_ELIGIBILITY_STATUS_ELIGIBLE: 2 },
}));
jest.mock('./config', () => ({ revenueCatKey: () => ({ key: 'appl_test', simulated: false }) }));

const mockRefresh = jest.fn<() => Promise<boolean>>();
jest.mock('../sync/supabase', () => ({ refreshServerEntitlement: () => mockRefresh() }));

const mockStore = {
  ready: true,
  heldBack: 0,
  syncNow: jest.fn(async () => {}),
  account: null as { userId: string; email: string | null } | null,
  preferences: { pro: false },
  setPreferences: jest.fn((p: { pro?: boolean }) => {
    mockStore.preferences = { ...mockStore.preferences, ...p };
  }),
};
jest.mock('../state/store', () => ({ useStore: () => mockStore }));

const FREE = { entitlements: { active: {} }, managementURL: null, requestDate: '2026-12-17T10:00:00Z' };
const PRO = {
  entitlements: { active: { pro_access: { willRenew: true, expirationDate: '2027-01-01T00:00:00Z', billingIssueDetectedAt: null, periodType: 'NORMAL', store: 'APP_STORE', isSandbox: false } } },
  managementURL: 'https://apps.apple.com/account/subscriptions',
  requestDate: '2026-12-17T10:00:05Z',
};

function load() {
  const wrapper = ({ children }: { children: React.ReactNode }) => <ProProvider>{children}</ProProvider>;
  return renderHook(() => usePro(), { wrapper });
}

const flush = () => act(async () => {});

beforeEach(() => {
  jest.clearAllMocks();
  // The provider configures the SDK once per app run.
  resetConfiguredForTests();
  listeners.clear();
  mockStore.ready = true;
  mockStore.account = null;
  mockStore.preferences = { pro: false };
  mockStore.heldBack = 0;
  mockRefresh.mockResolvedValue(true);
  mockPurchases.getCustomerInfo.mockResolvedValue(FREE);
  mockPurchases.isAnonymous.mockResolvedValue(true);
  mockPurchases.logIn.mockResolvedValue({ customerInfo: PRO, created: false });
  mockPurchases.logOut.mockResolvedValue(FREE);
  mockPurchases.checkTrialOrIntroductoryPriceEligibility.mockResolvedValue({});
});

describe('ProProvider', () => {
  it('waits for local data before configuring RevenueCat', async () => {
    mockStore.ready = false;
    const { rerender } = await load();
    expect(mockPurchases.configure).not.toHaveBeenCalled();
    mockStore.ready = true;
    await rerender({});
    await flush();
    expect(mockPurchases.configure).toHaveBeenCalledTimes(1);
    expect(mockPurchases.configure).toHaveBeenCalledWith({ apiKey: 'appl_test' });
  });

  it('shows the cached flag until RevenueCat answers, then caches its answer', async () => {
    mockStore.preferences = { pro: true };
    let answer!: (v: unknown) => void;
    mockPurchases.getCustomerInfo.mockReturnValue(new Promise((r) => (answer = r)));
    const { result } = await load();
    expect(result.current.status.active).toBe(true);
    await act(async () => answer(FREE));
    expect(result.current.status.active).toBe(false);
    expect(mockStore.setPreferences).toHaveBeenCalledWith({ pro: false });
  });

  it('follows customer info updates, e.g. a renewal or expiry', async () => {
    const { result } = await load();
    await flush();
    await act(async () => listeners.forEach((l) => l(PRO)));
    expect(result.current.status).toMatchObject({ active: true, willRenew: true, store: 'APP_STORE' });
    expect(mockStore.setPreferences).toHaveBeenLastCalledWith({ pro: true });
  });

  it('ignores an older answer that arrives after a newer one', async () => {
    let answer!: (v: unknown) => void;
    mockPurchases.getCustomerInfo.mockReturnValue(new Promise((r) => (answer = r)));
    const { result } = await load();
    mockPurchases.purchasePackage.mockResolvedValueOnce({ customerInfo: PRO });
    await act(() => result.current.purchase({ id: 'annual', pkg: {} } as never));
    await act(async () => answer({ ...FREE, requestDate: '2026-12-17T09:59:00Z' }));
    expect(result.current.status.active).toBe(true);
  });

  it('links purchases to the Renewly account on sign-in and unlinks on sign-out', async () => {
    const { rerender, result } = await load();
    await flush();
    // Anonymous at start: nothing to log out of.
    expect(mockPurchases.logOut).not.toHaveBeenCalled();

    mockStore.account = { userId: 'user-1', email: 'a@example.com' };
    await rerender({});
    await flush();
    expect(mockPurchases.logIn).toHaveBeenCalledWith('user-1');
    expect(result.current.status.active).toBe(true);

    mockStore.account = null;
    mockPurchases.isAnonymous.mockResolvedValue(false);
    await rerender({});
    await flush();
    expect(mockPurchases.logOut).toHaveBeenCalledTimes(1);
    expect(result.current.status.active).toBe(false);
  });

  it('tells the server about Pro once per signed-in user, and retries held-back uploads', async () => {
    mockPurchases.getCustomerInfo.mockResolvedValue(PRO);
    const { rerender } = await load();
    await flush();
    // Signed out: there is no server account to update.
    expect(mockRefresh).not.toHaveBeenCalled();

    mockStore.account = { userId: 'user-1', email: null };
    await rerender({});
    await flush();
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockStore.syncNow).not.toHaveBeenCalled();

    await rerender({});
    await flush();
    expect(mockRefresh).toHaveBeenCalledTimes(1);

    // The server refused subscriptions over the free limit: refresh, then upload again.
    mockStore.heldBack = 2;
    await rerender({});
    await flush();
    expect(mockRefresh).toHaveBeenCalledTimes(2);
    expect(mockStore.syncNow).toHaveBeenCalledTimes(1);
  });

  it('does not refresh the server for free users', async () => {
    mockStore.account = { userId: 'user-1', email: null };
    mockPurchases.logIn.mockResolvedValue({ customerInfo: FREE, created: false });
    await load();
    await flush();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('reports purchase outcomes', async () => {
    const { result } = await load();
    await flush();
    const plan = { id: 'annual', pkg: { identifier: '$rc_annual' } } as never;
    const buy = () => act(() => result.current.purchase(plan));

    mockPurchases.purchasePackage.mockResolvedValueOnce({ customerInfo: PRO });
    expect(await buy()).toEqual({ ok: true });
    expect(result.current.status.active).toBe(true);

    mockPurchases.purchasePackage.mockRejectedValueOnce({ code: '1', userCancelled: true });
    expect(await buy()).toEqual({ ok: false, message: null });

    mockPurchases.purchasePackage.mockResolvedValueOnce({ customerInfo: FREE });
    expect(await buy()).toMatchObject({ ok: false, message: expect.stringMatching(/Restore purchases/) });
  });

  it('restores purchases', async () => {
    const { result } = await load();
    await flush();
    const restore = () => act(() => result.current.restore());
    mockPurchases.restorePurchases.mockResolvedValueOnce(FREE);
    expect(await restore()).toEqual({ ok: true, active: false });
    mockPurchases.restorePurchases.mockResolvedValueOnce(PRO);
    expect(await restore()).toEqual({ ok: true, active: true });
    mockPurchases.restorePurchases.mockRejectedValueOnce({ code: '10' });
    expect(await restore()).toMatchObject({ ok: false, message: expect.stringMatching(/connection/) });
  });

  it('loads plans from the current offering', async () => {
    const product = (id: string, price: number) => ({ identifier: id, price, priceString: `$${price}`, currencyCode: 'USD', pricePerMonthString: null, introPrice: null });
    const annual = { identifier: '$rc_annual', product: product('y', 19.99) };
    const monthly = { identifier: '$rc_monthly', product: product('m', 2.99) };
    mockPurchases.getOfferings.mockResolvedValueOnce({ current: { annual, monthly, availablePackages: [annual, monthly] } });
    const { result } = await load();
    await act(() => result.current.loadPlans());
    expect(result.current.plansState).toBe('ready');
    expect(result.current.plans.map((p) => p.price)).toEqual(['$19.99 / year', '$2.99 / month']);

    mockPurchases.getOfferings.mockResolvedValueOnce({ current: null });
    await act(() => result.current.loadPlans());
    expect(result.current.plansState).toBe('error');
  });
});
