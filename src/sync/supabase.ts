import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { type Cursor, FreePlanLimitError, type ProfileRow, type Remote, type SubscriptionRow } from './types';

/**
 * Set these in `.env` (see `.env.example`). The publishable/anon key is safe
 * to ship in the app: Row Level Security is what protects the data.
 * Without them the app runs local-only and hides sign-in.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          storage: Platform.OS === 'web' && typeof window === 'undefined' ? undefined : AsyncStorage,
          autoRefreshToken: true,
          persistSession: true,
          // On the web, Google and Apple sign-in redirect back with a one-time code (PKCE) that the client exchanges on load.
          flowType: Platform.OS === 'web' ? 'pkce' : 'implicit',
          detectSessionInUrl: Platform.OS === 'web',
        },
      })
    : null;

export const isSyncConfigured = supabase !== null;

// Refresh the session only while the app is in the foreground (Supabase's recommendation for React Native).
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

const SUB_COLUMNS =
  'id,service_id,name,category,amount_minor,currency,cycle_unit,cycle_count,next_date,anchor_day,status,is_trial,payment_method,notes,url,cancel_url,reminder_offsets,price_history,payments,cancellation,created_at,updated_at,deleted_at,server_updated_at';

export function supabaseRemote(client: SupabaseClient, userId: string): Remote {
  return {
    async upsertSubscriptions(rows: SubscriptionRow[]) {
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await client.from('subscriptions').upsert(rows.slice(i, i + 200), { onConflict: 'id' });
        if (error?.code === 'RNW01') throw new FreePlanLimitError();
        if (error) throw error;
      }
    },
    async pullSubscriptions(after: Cursor | null, limit: number) {
      let q = client
        .from('subscriptions')
        .select(SUB_COLUMNS)
        .order('server_updated_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(limit);
      if (after) {
        q = q.or(`server_updated_at.gt."${after.ts}",and(server_updated_at.eq."${after.ts}",id.gt.${after.id})`);
      }
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as SubscriptionRow[];
    },
    async upsertProfile(row: ProfileRow) {
      const { error } = await client.from('profiles').upsert(row, { onConflict: 'user_id' });
      if (error) throw error;
    },
    async getProfile() {
      const { data, error } = await client.from('profiles').select('*').eq('user_id', userId).maybeSingle();
      if (error) throw error;
      return (data as ProfileRow | null) ?? null;
    },
  };
}

/**
 * Asks the server to re-read this user's Pro entitlement from RevenueCat
 * (the `refresh-entitlement` Edge Function), e.g. right after a purchase,
 * before RevenueCat's webhook arrives. Resolves to the server's answer.
 */
export async function refreshServerEntitlement(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.functions.invoke<{ pro: boolean }>('refresh-entitlement', { method: 'POST' });
  if (error) throw error;
  return !!data?.pro;
}

export type PaywallAction = 'view' | 'purchase_start' | 'purchase_success' | 'purchase_cancel' | 'purchase_error' | 'restore_success' | 'close';

/**
 * Records a paywall step for the conversion funnel (public.paywall_events).
 * Only for signed-in users; never throws and never delays the paywall.
 */
export function logPaywallEvent(event: { trigger: string; action: PaywallAction; plan?: 'annual' | 'monthly'; variant?: string }) {
  const client = supabase;
  if (!client) return;
  void (async () => {
    try {
      const { data } = await client.auth.getSession();
      if (!data.session) return;
      await client.from('paywall_events').insert({ trigger: event.trigger, action: event.action, plan: event.plan ?? null, variant: event.variant ?? null });
    } catch {
      // Analytics must never get in the way of a purchase.
    }
  })();
}
