// The real outside world for the handlers: RevenueCat's REST API and the
// database, with the service role (bypasses Row Level Security).
import { createClient } from 'jsr:@supabase/supabase-js@2';

import type { EntitlementRow, PurchaseEventRow } from './entitlement.ts';
import type { Deps } from './handlers.ts';

export function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing secret ${name}`);
  return v;
}

export const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function saveEvent(row: PurchaseEventRow): Promise<void> {
  const { error } = await admin.from('purchase_events').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
  // 23503: the user was deleted in the meantime. Keep the event without them.
  if (error?.code === '23503' && row.user_id) return saveEvent({ ...row, user_id: null });
  if (error) throw error;
}

export const deps: Deps = {
  async fetchSubscriber(userId) {
    const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${env('REVENUECAT_SECRET_KEY')}`, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`RevenueCat answered ${res.status}`);
    return await res.json();
  },
  async saveEntitlement(row: EntitlementRow) {
    const { error } = await admin.from('entitlements').upsert(row, { onConflict: 'user_id' });
    // 23503: the user was deleted in the meantime. Nothing to store.
    if (error && error.code !== '23503') throw error;
  },
  saveEvent,
  now: () => new Date(),
};

/** The signed-in user's id from the request's Supabase access token, or null. */
export async function userIdFromRequest(req: Request): Promise<string | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error ? null : (data.user?.id ?? null);
}
