// Pure helpers for mirroring RevenueCat's `pro` entitlement into Supabase.
// No imports, so they run (and are tested) anywhere.

/** The entitlement that unlocks Pro, as named in the RevenueCat dashboard. */
export const ENTITLEMENT_ID = 'pro';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A row of public.entitlements. */
export interface EntitlementRow {
  user_id: string;
  /** RevenueCat lists the entitlement. Whether it is current depends on the dates. */
  pro: boolean;
  expires_at: string | null;
  grace_until: string | null;
  product_id: string | null;
  store: string | null;
  refreshed_at: string;
}

interface RcEntitlement {
  expires_date?: string | null;
  grace_period_expires_date?: string | null;
  product_identifier?: string | null;
}

interface RcSubscriberResponse {
  subscriber?: {
    entitlements?: Record<string, RcEntitlement | undefined>;
    subscriptions?: Record<string, { store?: string } | undefined>;
    non_subscriptions?: Record<string, { store?: string }[] | undefined>;
  };
}

/** Turns RevenueCat's GET /v1/subscribers/{id} response into an entitlements row. */
export function entitlementFromSubscriber(userId: string, body: unknown, now: Date): EntitlementRow {
  const sub = (body as RcSubscriberResponse | null)?.subscriber;
  const e = sub?.entitlements?.[ENTITLEMENT_ID];
  const base = { user_id: userId, refreshed_at: now.toISOString() };
  if (!e) return { ...base, pro: false, expires_at: null, grace_until: null, product_id: null, store: null };
  const product = e.product_identifier ?? null;
  const store = product ? (sub?.subscriptions?.[product]?.store ?? sub?.non_subscriptions?.[product]?.[0]?.store ?? null) : null;
  return {
    ...base,
    pro: true,
    expires_at: e.expires_date ?? null,
    grace_until: e.grace_period_expires_date ?? null,
    product_id: product,
    store,
  };
}

/** Same rule as public.has_pro(). */
export function isCurrent(row: Pick<EntitlementRow, 'pro' | 'expires_at' | 'grace_until'>, now: Date): boolean {
  if (!row.pro) return false;
  const t = now.getTime();
  if (row.expires_at === null) return true;
  return Date.parse(row.expires_at) > t || (row.grace_until !== null && Date.parse(row.grace_until) > t);
}

/**
 * The Renewly users a RevenueCat webhook event is about. Signed-in users'
 * RevenueCat ids are their Supabase user ids (UUIDs). Anonymous ids
 * ($RCAnonymousID:…) are skipped: they have no account to update.
 */
export function userIdsFromEvent(body: unknown): string[] {
  const event = (body as { event?: Record<string, unknown> } | null)?.event;
  if (!event) return [];
  const list = (v: unknown) => (Array.isArray(v) ? v : [v]);
  const candidates = [
    ...list(event.app_user_id),
    ...list(event.original_app_user_id),
    ...list(event.aliases),
    // TRANSFER events move purchases between users: refresh both sides.
    ...list(event.transferred_from),
    ...list(event.transferred_to),
  ];
  const ids = candidates.filter((v): v is string => typeof v === 'string' && UUID.test(v)).map((v) => v.toLowerCase());
  return [...new Set(ids)];
}

/** Checks the webhook's Authorization header in constant time. */
export function isAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const a = new TextEncoder().encode(header);
  const b = new TextEncoder().encode(`Bearer ${secret}`);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}
