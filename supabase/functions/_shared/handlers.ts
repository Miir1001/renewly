// Request handlers with their outside world passed in, so they can be tested
// without RevenueCat or a database. The index.ts files wire in the real ones.
import {
  entitlementFromSubscriber,
  isAuthorized,
  isCurrent,
  purchaseEventFromWebhook,
  userIdsFromEvent,
  type EntitlementRow,
  type PurchaseEventRow,
} from './entitlement.ts';

export interface Deps {
  /** RevenueCat GET /v1/subscribers/{id}. Throws if RevenueCat can't answer. */
  fetchSubscriber(userId: string): Promise<unknown>;
  /** Upserts the row. Ignores users that no longer exist. */
  saveEntitlement(row: EntitlementRow): Promise<void>;
  /** Stores a webhook event once; a repeat with the same id is ignored. */
  saveEvent(row: PurchaseEventRow): Promise<void>;
  now(): Date;
}

/** Reads the user's current state from RevenueCat and stores it. */
export async function refreshUser(deps: Deps, userId: string): Promise<EntitlementRow> {
  const row = entitlementFromSubscriber(userId, await deps.fetchSubscriber(userId), deps.now());
  await deps.saveEntitlement(row);
  return row;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

/**
 * RevenueCat webhook. Events can arrive late, twice or out of order, so the
 * event body is only used to find the users and as history (stored once per
 * event id): their state is always re-read from RevenueCat. A 5xx makes
 * RevenueCat retry.
 */
export async function handleWebhook(req: Request, deps: Deps & { secret: string | undefined }): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!isAuthorized(req.headers.get('Authorization'), deps.secret)) return json({ error: 'unauthorized' }, 401);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid JSON' }, 400);
  }
  const ids = userIdsFromEvent(body);
  try {
    const event = purchaseEventFromWebhook(body, ids[0] ?? null, deps.now());
    if (event) await deps.saveEvent(event);
    for (const id of ids) await refreshUser(deps, id);
  } catch (e) {
    console.error('revenuecat-webhook: refresh failed', e);
    return json({ error: 'refresh failed' }, 500);
  }
  return json({ refreshed: ids.length });
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/**
 * Lets the signed-in user ask for their entitlement to be re-read right away,
 * e.g. just after a purchase, before RevenueCat's webhook has arrived.
 */
export async function handleRefresh(
  req: Request,
  deps: Deps & { userIdFrom(req: Request): Promise<string | null> },
): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405, CORS);
  const userId = await deps.userIdFrom(req);
  if (!userId) return json({ error: 'unauthorized' }, 401, CORS);
  try {
    const row = await refreshUser(deps, userId);
    return json({ pro: isCurrent(row, deps.now()), expires_at: row.expires_at }, 200, CORS);
  } catch (e) {
    console.error('refresh-entitlement: refresh failed', e);
    return json({ error: 'refresh failed' }, 502, CORS);
  }
}
