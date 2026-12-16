import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { anchorDayOf, rollForward } from '../lib/billing';
import { todayISO } from '../lib/dates';
import { syncReminders } from '../lib/notifications';
import { FREE_SUBSCRIPTION_LIMIT, type Preferences, type Subscription } from '../lib/types';

const STORAGE_KEY = 'renewly/state/v1';

interface PersistedState {
  version: 1;
  subscriptions: Subscription[];
  preferences: Preferences;
}

export const DEFAULT_PREFERENCES: Preferences = {
  currency: 'USD',
  defaultReminderOffsets: [3, 1],
  reminderHour: 9,
  notificationsEnabled: true,
  onboarded: false,
  pro: false,
};

export type SubscriptionInput = Omit<
  Subscription,
  'id' | 'createdAt' | 'updatedAt' | 'priceHistory' | 'payments' | 'anchorDay'
> & { anchorDay?: number };

interface Store {
  ready: boolean;
  subscriptions: Subscription[];
  preferences: Preferences;
  today: string;
  canAddMore: boolean;
  add(input: SubscriptionInput): Subscription;
  update(id: string, input: Partial<SubscriptionInput>): void;
  remove(id: string): void;
  setStatus(id: string, status: Subscription['status']): void;
  markCancellationRequested(id: string): void;
  confirmPayment(id: string, date: string): void;
  setPreferences(p: Partial<Preferences>): void;
  importData(json: string): void;
  exportData(): string;
  reset(): void;
}

const StoreContext = createContext<Store | null>(null);

function uid() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Moves past renewal dates forward and records the assumed charges. */
function normalise(subs: Subscription[], today: string): Subscription[] {
  let changed = false;
  const next = subs.map((s) => {
    if (s.status !== 'active' || s.nextDate >= today) return s;
    changed = true;
    // For a trial, the first passed date is when it converted to a paid plan.
    const rolled = rollForward(s.nextDate, s.cycle, s.anchorDay, today);
    return {
      ...s,
      isTrial: false,
      nextDate: rolled.nextDate,
      payments: [
        ...s.payments,
        ...rolled.passed.map((date) => ({ date, amountMinor: s.amountMinor, currency: s.currency, status: 'expected' as const })),
      ],
    };
  });
  return changed ? next : subs;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [preferences, setPrefs] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [today, setToday] = useState(todayISO());
  const loaded = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const state = JSON.parse(raw) as PersistedState;
          setSubscriptions(normalise(state.subscriptions ?? [], todayISO()));
          setPrefs({ ...DEFAULT_PREFERENCES, ...state.preferences });
        }
      } catch (e) {
        console.warn('Could not load saved data', e);
      } finally {
        loaded.current = true;
        setReady(true);
      }
    })();
  }, []);

  // Roll dates forward when the day changes while the app is open.
  useEffect(() => {
    const t = setInterval(() => {
      const now = todayISO();
      if (now !== today) {
        setToday(now);
        setSubscriptions((s) => normalise(s, now));
      }
    }, 60_000);
    return () => clearInterval(t);
  }, [today]);

  useEffect(() => {
    if (!loaded.current) return;
    const state: PersistedState = { version: 1, subscriptions, preferences };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch((e) => console.warn('Save failed', e));
  }, [subscriptions, preferences]);

  // Reschedule only when something that affects reminders changes (not e.g. the display name).
  const { notificationsEnabled, reminderHour } = preferences;
  useEffect(() => {
    if (!loaded.current) return;
    syncReminders(subscriptions, { ...preferences, notificationsEnabled, reminderHour }).catch((e) =>
      console.warn('Reminder sync failed', e),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscriptions, notificationsEnabled, reminderHour, today]);

  const countsTowardLimit = subscriptions.filter((s) => s.status !== 'cancelled').length;
  const canAddMore = preferences.pro || countsTowardLimit < FREE_SUBSCRIPTION_LIMIT;

  const add = useCallback((input: SubscriptionInput) => {
    const now = new Date().toISOString();
    const sub: Subscription = {
      ...input,
      anchorDay: input.anchorDay ?? anchorDayOf(input.nextDate),
      id: uid(),
      createdAt: now,
      updatedAt: now,
      priceHistory: [{ amountMinor: input.amountMinor, currency: input.currency, changedAt: todayISO() }],
      payments: [],
    };
    setSubscriptions((s) => normalise([...s, sub], todayISO()));
    return sub;
  }, []);

  const update = useCallback((id: string, input: Partial<SubscriptionInput>) => {
    setSubscriptions((list) =>
      normalise(
        list.map((s) => {
          if (s.id !== id) return s;
          const next: Subscription = { ...s, ...input, updatedAt: new Date().toISOString() };
          if (input.nextDate && input.nextDate !== s.nextDate && input.anchorDay === undefined) {
            next.anchorDay = anchorDayOf(input.nextDate);
          }
          const priceChanged =
            (input.amountMinor !== undefined && input.amountMinor !== s.amountMinor) ||
            (input.currency !== undefined && input.currency !== s.currency);
          if (priceChanged) {
            next.priceHistory = [...s.priceHistory, { amountMinor: next.amountMinor, currency: next.currency, changedAt: todayISO() }];
          }
          return next;
        }),
        todayISO(),
      ),
    );
  }, []);

  const remove = useCallback((id: string) => setSubscriptions((s) => s.filter((x) => x.id !== id)), []);

  const setStatus = useCallback((id: string, status: Subscription['status']) => {
    setSubscriptions((list) =>
      normalise(
        list.map((s) => {
          if (s.id !== id) return s;
          const next = { ...s, status, updatedAt: new Date().toISOString() };
          if (status === 'cancelled') next.cancellation = { ...s.cancellation, confirmedAt: todayISO() };
          if (status === 'active') {
            next.cancellation = undefined;
            // Nothing was charged while paused or cancelled: skip missed dates without recording payments.
            next.nextDate = rollForward(s.nextDate, s.cycle, s.anchorDay, todayISO()).nextDate;
          }
          return next;
        }),
        todayISO(),
      ),
    );
  }, []);

  const markCancellationRequested = useCallback((id: string) => {
    setSubscriptions((list) =>
      list.map((s) => (s.id === id ? { ...s, cancellation: { ...s.cancellation, requestedAt: todayISO() } } : s)),
    );
  }, []);

  const confirmPayment = useCallback((id: string, date: string) => {
    setSubscriptions((list) =>
      list.map((s) =>
        s.id === id
          ? { ...s, payments: s.payments.map((p) => (p.date === date ? { ...p, status: 'confirmed' as const } : p)) }
          : s,
      ),
    );
  }, []);

  const setPreferences = useCallback((p: Partial<Preferences>) => setPrefs((cur) => ({ ...cur, ...p })), []);

  const exportData = useCallback(
    () => JSON.stringify({ version: 1, subscriptions, preferences } satisfies PersistedState, null, 2),
    [subscriptions, preferences],
  );

  const importData = useCallback((json: string) => {
    const state = JSON.parse(json) as PersistedState;
    if (state.version !== 1 || !Array.isArray(state.subscriptions)) throw new Error('Not a Renewly backup');
    setSubscriptions(normalise(state.subscriptions, todayISO()));
    setPrefs({ ...DEFAULT_PREFERENCES, ...state.preferences });
  }, []);

  const reset = useCallback(() => {
    setSubscriptions([]);
    setPrefs(DEFAULT_PREFERENCES);
  }, []);

  const value = useMemo<Store>(
    () => ({
      ready,
      subscriptions,
      preferences,
      today,
      canAddMore,
      add,
      update,
      remove,
      setStatus,
      markCancellationRequested,
      confirmPayment,
      setPreferences,
      importData,
      exportData,
      reset,
    }),
    [ready, subscriptions, preferences, today, canAddMore, add, update, remove, setStatus, markCancellationRequested, confirmPayment, setPreferences, importData, exportData, reset],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

export function useSubscription(id: string | undefined) {
  const { subscriptions } = useStore();
  return subscriptions.find((s) => s.id === id);
}
