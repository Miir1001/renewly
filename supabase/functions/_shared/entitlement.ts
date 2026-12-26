// Pure helpers for mirroring RevenueCat's `pro_access` entitlement into Supabase.
// No imports, so they run (and are tested) anywhere.

/** The entitlement that unlocks Pro, as named in the RevenueCat dashboard. */
export const ENTITLEMENT_ID = 'pro_access';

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
  /** 'normal', 'trial' or 'intro'. */
  period_type: 'normal' | 'trial' | 'intro' | null;
  /** False once auto-renew is off; Pro stays until expires_at. */
  will_renew: boolean;
  billing_issue_at: string | null;
  refreshed_at: string;
}

interface RcSubscription {
  store?: string;
  period_type?: string;
  unsubscribe_detected_at?: string | null;
  billing_issues_detected_at?: string | null;
}

interface RcEntitlement {
  expires_date?: string | null;
  grace_period_expires_date?: string | null;
  product_identifier?: string | null;
}

interface RcSubscriberResponse {
  subscriber?: {
    entitlements?: Record<string, RcEntitlement | undefined>;
    subscriptions?: Record<string, RcSubscription | undefined>;
    non_subscriptions?: Record<string, { store?: string }[] | undefined>;
  };
}

/** Turns RevenueCat's GET /v1/subscribers/{id} response into an entitlements row. */
export function entitlementFromSubscriber(userId: string, body: unknown, now: Date): EntitlementRow {
  const sub = (body as RcSubscriberResponse | null)?.subscriber;
  const e = sub?.entitlements?.[ENTITLEMENT_ID];
  const base = { user_id: userId, refreshed_at: now.toISOString() };
  if (!e) {
    return { ...base, pro: false, expires_at: null, grace_until: null, product_id: null, store: null, period_type: null, will_renew: false, billing_issue_at: null };
  }
  const product = e.product_identifier ?? null;
  const subscription = product ? sub?.subscriptions?.[product] : undefined;
  const store = subscription?.store ?? (product ? sub?.non_subscriptions?.[product]?.[0]?.store : undefined) ?? null;
  const period = subscription?.period_type;
  return {
    ...base,
    pro: true,
    expires_at: e.expires_date ?? null,
    grace_until: e.grace_period_expires_date ?? null,
    product_id: product,
    store,
    period_type: period === 'normal' || period === 'trial' || period === 'intro' ? period : null,
    // A one-time purchase (no subscription) never needs renewing.
    will_renew: subscription ? !subscription.unsubscribe_detected_at : e.expires_date == null,
    billing_issue_at: subscription?.billing_issues_detected_at ?? null,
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

/** A row of public.purchase_events. */
export interface PurchaseEventRow {
  id: string;
  user_id: string | null;
  type: string;
  product_id: string | null;
  period_type: string | null;
  store: string | null;
  environment: 'PRODUCTION' | 'SANDBOX' | null;
  price: number | null;
  currency: string | null;
  event_at: string;
}

const str = (v: unknown, max: number) => (typeof v === 'string' && v.length > 0 ? v.slice(0, max) : null);

/**
 * The webhook event as a purchase_events row, or null when it has no id.
 * `userId` is the account the event is about (the first of userIdsFromEvent).
 */
export function purchaseEventFromWebhook(body: unknown, userId: string | null, now: Date): PurchaseEventRow | null {
  const e = (body as { event?: Record<string, unknown> } | null)?.event;
  const id = str(e?.id, 100);
  if (!e || !id) return null;
  const ms = typeof e.event_timestamp_ms === 'number' ? e.event_timestamp_ms : NaN;
  const env = e.environment === 'PRODUCTION' || e.environment === 'SANDBOX' ? e.environment : null;
  const currency = str(e.currency, 3);
  return {
    id,
    user_id: userId,
    type: str(e.type, 40) ?? 'UNKNOWN',
    product_id: str(e.product_id, 200),
    period_type: str(e.period_type, 20)?.toLowerCase() ?? null,
    store: str(e.store, 40)?.toLowerCase() ?? null,
    environment: env,
    price: typeof e.price === 'number' && Number.isFinite(e.price) ? e.price : null,
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
    event_at: new Date(Number.isFinite(ms) ? ms : now.getTime()).toISOString(),
  };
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
