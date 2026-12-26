import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { revokeAppleSignIn, signOutOfProviders, usesAppleSignIn } from '../auth/social';
import { anchorDayOf, rollForward } from '../lib/billing';
import { todayISO } from '../lib/dates';
import { syncReminders } from '../lib/notifications';
import { type AppearancePreference, type LanguagePreference, type Preferences, type Subscription } from '../lib/types';
import { canAddSubscription } from '../pro/features';
import { type LocalState, linkAccount, runSync } from '../sync/engine';
import { SYNCED_PREFERENCE_KEYS } from '../sync/mapping';
import { supabase, supabaseRemote } from '../sync/supabase';
import { EMPTY_SYNC_STATE, type SyncState } from '../sync/types';

const STORAGE_KEY = 'renewly/state/v1';
const AUTO_SYNC_DELAY_MS = 1500;
const PERIODIC_SYNC_MS = 5 * 60_000;

interface PersistedState {
  version: 1;
  subscriptions: Subscription[];
  preferences: Preferences;
  sync?: SyncState;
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

export type SyncStatus =
  | { state: 'off' } // not configured, or signed out
  | { state: 'idle'; lastSyncedAt: string | null }
  | { state: 'syncing' }
  | { state: 'error'; message: string; lastSyncedAt: string | null };

interface Store {
  ready: boolean;
  subscriptions: Subscription[];
  preferences: Preferences;
  today: string;
  canAddMore: boolean;
  /** Signed-in account, when cloud sync is configured. */
  account: { email: string | null; userId: string; apple: boolean } | null;
  syncStatus: SyncStatus;
  pendingChanges: number;
  /** Subscriptions the server refused (free plan limit). They stay on this device, queued. */
  heldBack: number;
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
  syncNow(): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
}

const StoreContext = createContext<Store | null>(null);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uid() {
  return Crypto.randomUUID();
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

/** Older builds used short random ids; the server needs UUIDs. */
function migrateIds(subs: Subscription[]): Subscription[] {
  return subs.map((s) => (UUID.test(s.id) ? s : { ...s, id: uid() }));
}

function errorMessage(e: unknown) {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return 'Sync failed';
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [preferences, setPrefs] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [sync, setSync] = useState<SyncState>(EMPTY_SYNC_STATE);
  const [session, setSession] = useState<Session | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [heldBack, setHeldBack] = useState<string[]>([]);
  const [today, setToday] = useState(todayISO());
  const loaded = useRef(false);

  // Latest state for async code (the sync engine reads through this).
  const latest = useRef<LocalState>({ subscriptions, preferences, sync });
  useLayoutEffect(() => {
    latest.current = { subscriptions, preferences, sync };
  });

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const state = JSON.parse(raw) as PersistedState;
          setSubscriptions(normalise(migrateIds(state.subscriptions ?? []), todayISO()));
          setPrefs({ ...DEFAULT_PREFERENCES, ...state.preferences });
          setSync({ ...EMPTY_SYNC_STATE, ...state.sync });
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
    const state: PersistedState = { version: 1, subscriptions, preferences, sync };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch((e) => console.warn('Save failed', e));
  }, [subscriptions, preferences, sync]);

  // Reschedule only when something that affects reminders changes (not e.g. the display name).
  const { notificationsEnabled, reminderHour } = preferences;
  useEffect(() => {
    if (!loaded.current) return;
    syncReminders(subscriptions, { ...preferences, notificationsEnabled, reminderHour }).catch((e) =>
      console.warn('Reminder sync failed', e),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscriptions, notificationsEnabled, reminderHour, today]);

  // ---------------------------------------------------------------------------
  // Change tracking
  // ---------------------------------------------------------------------------

  const markDirty = useCallback((...ids: string[]) => {
    setSync((s) => (s.userId ? { ...s, dirtyIds: [...new Set([...s.dirtyIds, ...ids])] } : s));
  }, []);

  const countsTowardLimit = subscriptions.filter((s) => s.status !== 'cancelled').length;
  const canAddMore = canAddSubscription({ proActive: preferences.pro, subscriptionCount: countsTowardLimit });

  const add = useCallback(
    (input: SubscriptionInput) => {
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
      markDirty(sub.id);
      return sub;
    },
    [markDirty],
  );

  /** Applies `fn` to one subscription, stamps it as edited now, and queues it for sync. */
  const edit = useCallback(
    (id: string, fn: (s: Subscription) => Subscription) => {
      setSubscriptions((list) =>
        normalise(
          list.map((s) => (s.id === id ? { ...fn(s), updatedAt: new Date().toISOString() } : s)),
          todayISO(),
        ),
      );
      markDirty(id);
    },
    [markDirty],
  );

  const update = useCallback(
    (id: string, input: Partial<SubscriptionInput>) =>
      edit(id, (s) => {
        const next: Subscription = { ...s, ...input };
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
    [edit],
  );

  const remove = useCallback((id: string) => {
    setSubscriptions((s) => s.filter((x) => x.id !== id));
    setSync((s) =>
      s.userId
        ? {
            ...s,
            dirtyIds: s.dirtyIds.filter((d) => d !== id),
            tombstones: [...s.tombstones.filter((t) => t.id !== id), { id, deletedAt: new Date().toISOString() }],
          }
        : s,
    );
  }, []);

  const setStatus = useCallback(
    (id: string, status: Subscription['status']) =>
      edit(id, (s) => {
        const next = { ...s, status };
        if (status === 'cancelled') next.cancellation = { ...s.cancellation, confirmedAt: todayISO() };
        if (status === 'active') {
          next.cancellation = undefined;
          // Nothing was charged while paused or cancelled: skip missed dates without recording payments.
          next.nextDate = rollForward(s.nextDate, s.cycle, s.anchorDay, todayISO()).nextDate;
        }
        return next;
      }),
    [edit],
  );

  const markCancellationRequested = useCallback(
    (id: string) => edit(id, (s) => ({ ...s, cancellation: { ...s.cancellation, requestedAt: todayISO() } })),
    [edit],
  );

  const confirmPayment = useCallback(
    (id: string, date: string) =>
      edit(id, (s) => ({ ...s, payments: s.payments.map((p) => (p.date === date ? { ...p, status: 'confirmed' as const } : p)) })),
    [edit],
  );

  const setPreferences = useCallback((p: Partial<Preferences>) => {
    const cur = latest.current.preferences;
    const next = { ...cur, ...p };
    // Update the ref now so several calls in one tick build on each other.
    latest.current = { ...latest.current, preferences: next };
    setPrefs(next);
    const syncedChanged = SYNCED_PREFERENCE_KEYS.some((k) => JSON.stringify(cur[k]) !== JSON.stringify(next[k]));
    if (next.onboarded && (syncedChanged || !cur.onboarded)) {
      setSync((s) => ({ ...s, profileDirty: !!s.userId, prefsUpdatedAt: new Date().toISOString() }));
    }
  }, []);

  const exportData = useCallback(
    () => JSON.stringify({ version: 1, subscriptions, preferences } satisfies PersistedState, null, 2),
    [subscriptions, preferences],
  );

  const importData = useCallback((json: string) => {
    const state = JSON.parse(json) as PersistedState;
    if (state.version !== 1 || !Array.isArray(state.subscriptions)) throw new Error('Not a Renewly backup');
    const now = new Date().toISOString();
    const imported = normalise(migrateIds(state.subscriptions), todayISO()).map((s) => ({ ...s, updatedAt: now }));
    const removed = latest.current.subscriptions.filter((s) => !imported.some((i) => i.id === s.id));
    setSubscriptions(imported);
    setPrefs((cur) => ({ ...DEFAULT_PREFERENCES, ...state.preferences, onboarded: true, pro: cur.pro, appearance: cur.appearance, language: cur.language }));
    setSync((s) =>
      s.userId
        ? {
            ...s,
            dirtyIds: imported.map((i) => i.id),
            tombstones: [...s.tombstones, ...removed.map((r) => ({ id: r.id, deletedAt: now }))],
            profileDirty: true,
            prefsUpdatedAt: now,
          }
        : s,
    );
  }, []);

  /** Deletes every subscription. When signed in, the deletions sync to the account too. */
  const reset = useCallback(() => {
    const now = new Date().toISOString();
    const ids = latest.current.subscriptions.map((s) => s.id);
    setSubscriptions([]);
    setSync((s) =>
      s.userId ? { ...s, dirtyIds: [], tombstones: [...s.tombstones, ...ids.map((id) => ({ id, deletedAt: now }))] } : s,
    );
    // Only the subscriptions go: name, currency, reminders and the rest of the settings stay, so the user isn't sent back to onboarding.
  }, []);

  /** Removes all local data, e.g. after signing out (the account keeps its copy). */
  const clearDevice = useCallback(() => {
    setSubscriptions([]);
    // Look and language belong to the device, so they stay after signing out.
    setPrefs({ ...DEFAULT_PREFERENCES, appearance: latest.current.preferences.appearance, language: latest.current.preferences.language });
    setSync(EMPTY_SYNC_STATE);
    setSyncError(null);
    setHeldBack([]);
  }, []);

  // ---------------------------------------------------------------------------
  // Accounts and sync
  // ---------------------------------------------------------------------------

  // Listen for sign-in once local data has loaded, and link this device's data
  // to the account the first time it signs in.
  useEffect(() => {
    if (!supabase || !ready) return;
    const apply = (next: Session | null) => {
      setSession(next);
      const id = next?.user.id;
      const current = latest.current.sync;
      if (!id || current.userId === id) return;
      let linked: SyncState;
      if (current.userId) {
        // Data on this device belongs to another account: never merge it into this one.
        setSubscriptions([]);
        setPrefs(DEFAULT_PREFERENCES);
        linked = linkAccount({ subscriptions: [], preferences: DEFAULT_PREFERENCES, sync: EMPTY_SYNC_STATE }, id);
      } else {
        linked = linkAccount(latest.current, id);
      }
      latest.current = { ...latest.current, sync: linked };
      setSync(linked);
      // Google and Apple share the user's name with the account: use it if we have none yet.
      const meta = next.user.user_metadata;
      const name = [meta?.full_name, meta?.name].find((v): v is string => typeof v === 'string' && v.trim() !== '');
      if (name && !latest.current.preferences.name) setPreferences({ name: name.trim() });
    };
    // Also fires once straight away with the stored session.
    const { data } = supabase.auth.onAuthStateChange((_event, s) => apply(s));
    return () => data.subscription.unsubscribe();
  }, [ready, setPreferences]);

  const userId = session?.user.id ?? null;

  const running = useRef(false);
  const syncNow = useCallback(async () => {
    if (!supabase || !userId || running.current || latest.current.sync.userId !== userId) return;
    running.current = true;
    setSyncing(true);
    try {
      const result = await runSync(
        supabaseRemote(supabase, userId),
        () => latest.current,
        {
          subscriptions: (fn) => {
            latest.current = { ...latest.current, subscriptions: normalise(fn(latest.current.subscriptions), todayISO()) };
            setSubscriptions(latest.current.subscriptions);
          },
          preferences: (patch) => {
            latest.current = { ...latest.current, preferences: { ...latest.current.preferences, ...patch } };
            setPrefs(latest.current.preferences);
          },
          sync: (fn) => {
            latest.current = { ...latest.current, sync: fn(latest.current.sync) };
            setSync(latest.current.sync);
          },
        },
        { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      );
      setSyncError(null);
      setHeldBack(result.heldBack);
    } catch (e) {
      setSyncError(errorMessage(e));
    } finally {
      running.current = false;
      setSyncing(false);
    }
  }, [userId]);

  // Sync shortly after local changes, when the app returns to the foreground, and every few minutes.
  const pending = sync.dirtyIds.length + sync.tombstones.length + (sync.profileDirty ? 1 : 0);
  const linked = !!userId && sync.userId === userId;
  useEffect(() => {
    if (!linked) return;
    const t = setTimeout(syncNow, pending ? AUTO_SYNC_DELAY_MS : 0);
    return () => clearTimeout(t);
  }, [linked, pending, syncNow]);

  useEffect(() => {
    if (!linked) return;
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncNow());
    const t = setInterval(syncNow, PERIODIC_SYNC_MS);
    return () => {
      sub.remove();
      clearInterval(t);
    };
  }, [linked, syncNow]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await syncNow();
    const s = latest.current.sync;
    const held = s.dirtyIds.filter((id) => heldBack.includes(id)).length;
    if (held) {
      throw new Error(
        `${held} ${held === 1 ? 'subscription is' : 'subscriptions are'} over the free plan limit and not in your account yet, so signing out would delete ${held === 1 ? 'it' : 'them'}. Upgrade to Pro, or cancel or delete extra subscriptions, then try again.`,
      );
    }
    if (s.dirtyIds.length || s.tombstones.length || s.profileDirty) {
      throw new Error('Some changes have not been uploaded yet. Check your connection and try again.');
    }
    await supabase.auth.signOut({ scope: 'local' });
    await signOutOfProviders();
    clearDevice();
  }, [syncNow, clearDevice, heldBack]);

  const deleteAccount = useCallback(async () => {
    if (!supabase) return;
    // Apple requires apps to revoke Sign in with Apple when the account goes.
    if (usesAppleSignIn(session)) {
      let confirmed = true;
      try {
        confirmed = await revokeAppleSignIn();
      } catch (e) {
        // Don't keep the user's data hostage to Apple's servers: delete anyway.
        console.warn('Could not revoke Sign in with Apple', e);
      }
      // The user closed Apple's sheet: nothing is deleted.
      if (!confirmed) return;
    }
    const { error } = await supabase.rpc('delete_account');
    if (error) throw error;
    await supabase.auth.signOut({ scope: 'local' });
    await signOutOfProviders();
    clearDevice();
  }, [clearDevice, session]);

  const syncStatus: SyncStatus = !supabase || !userId
    ? { state: 'off' }
    : syncing
      ? { state: 'syncing' }
      : syncError
        ? { state: 'error', message: syncError, lastSyncedAt: sync.lastSyncedAt }
        : { state: 'idle', lastSyncedAt: sync.lastSyncedAt };

  const account = useMemo(
    () => (session ? { email: session.user.email ?? null, userId: session.user.id, apple: usesAppleSignIn(session) } : null),
    [session],
  );

  const value = useMemo<Store>(
    () => ({
      ready,
      subscriptions,
      preferences,
      today,
      canAddMore,
      account,
      syncStatus,
      pendingChanges: pending,
      heldBack: heldBack.length,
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
      syncNow,
      signOut,
      deleteAccount,
    }),
    // syncStatus is rebuilt each render from the values below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, subscriptions, preferences, today, canAddMore, account, syncing, syncError, sync.lastSyncedAt, pending, heldBack, add, update, remove, setStatus, markCancellationRequested, confirmPayment, setPreferences, importData, exportData, reset, syncNow, signOut, deleteAccount],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

/** The light/dark choice; 'system' outside the store (e.g. in tests). */
export function useAppearance(): AppearancePreference {
  return useContext(StoreContext)?.preferences.appearance ?? 'system';
}

/** The language choice; 'system' outside the store (e.g. in tests). */
export function useLanguagePreference(): LanguagePreference {
  return useContext(StoreContext)?.preferences.language ?? 'system';
}

export function useSubscription(id: string | undefined) {
  const { subscriptions } = useStore();
  return subscriptions.find((s) => s.id === id);
}
