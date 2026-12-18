import { assertEquals } from 'jsr:@std/assert@1';

import {
  entitlementFromSubscriber,
  isAuthorized,
  isCurrent,
  purchaseEventFromWebhook,
  userIdsFromEvent,
  type EntitlementRow,
  type PurchaseEventRow,
} from './entitlement.ts';
import { type Deps, handleRefresh, handleWebhook } from './handlers.ts';

const NOW = new Date('2027-01-15T12:00:00Z');
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';

const subscriber = (entitlement: Record<string, unknown> | null, subscription: Record<string, unknown> = {}) => ({
  subscriber: {
    entitlements: entitlement ? { pro_access: entitlement } : {},
    subscriptions: { renewly_pro_annual: { store: 'app_store', period_type: 'normal', ...subscription } },
  },
});

Deno.test('entitlementFromSubscriber reads the pro_access entitlement', () => {
  const row = entitlementFromSubscriber(
    A,
    subscriber({ expires_date: '2028-01-01T00:00:00Z', grace_period_expires_date: null, product_identifier: 'renewly_pro_annual' }),
    NOW,
  );
  assertEquals(row, {
    user_id: A,
    pro: true,
    expires_at: '2028-01-01T00:00:00Z',
    grace_until: null,
    product_id: 'renewly_pro_annual',
    store: 'app_store',
    period_type: 'normal',
    will_renew: true,
    billing_issue_at: null,
    refreshed_at: NOW.toISOString(),
  });
});

Deno.test('entitlementFromSubscriber reads trial, cancellation and billing problems', () => {
  const e = { expires_date: '2027-01-22T00:00:00Z', product_identifier: 'renewly_pro_annual' };
  const trial = entitlementFromSubscriber(A, subscriber(e, { period_type: 'trial' }), NOW);
  assertEquals([trial.period_type, trial.will_renew], ['trial', true]);
  const cancelled = entitlementFromSubscriber(A, subscriber(e, { unsubscribe_detected_at: '2027-01-16T00:00:00Z' }), NOW);
  assertEquals(cancelled.will_renew, false);
  const billing = entitlementFromSubscriber(A, subscriber(e, { billing_issues_detected_at: '2027-01-21T00:00:00Z' }), NOW);
  assertEquals(billing.billing_issue_at, '2027-01-21T00:00:00Z');
  // The old entitlement name no longer counts.
  assertEquals(entitlementFromSubscriber(A, { subscriber: { entitlements: { pro: e } } }, NOW).pro, false);
});

Deno.test('purchaseEventFromWebhook keeps the useful fields of an event', () => {
  const row = purchaseEventFromWebhook(
    {
      event: {
        id: 'evt_123',
        type: 'INITIAL_PURCHASE',
        app_user_id: A,
        product_id: 'renewly_pro_annual',
        period_type: 'TRIAL',
        store: 'APP_STORE',
        environment: 'SANDBOX',
        price: 0,
        currency: 'USD',
        event_timestamp_ms: Date.parse('2027-01-15T09:00:00Z'),
      },
    },
    A,
    NOW,
  );
  assertEquals(row, {
    id: 'evt_123',
    user_id: A,
    type: 'INITIAL_PURCHASE',
    product_id: 'renewly_pro_annual',
    period_type: 'trial',
    store: 'app_store',
    environment: 'SANDBOX',
    price: 0,
    currency: 'USD',
    event_at: '2027-01-15T09:00:00.000Z',
  });
  assertEquals(purchaseEventFromWebhook({ event: { type: 'TEST' } }, null, NOW), null);
  assertEquals(purchaseEventFromWebhook(null, null, NOW), null);
});

Deno.test('entitlementFromSubscriber: no entitlement, or no subscriber, means no Pro', () => {
  assertEquals(entitlementFromSubscriber(A, subscriber(null), NOW).pro, false);
  assertEquals(entitlementFromSubscriber(A, {}, NOW).pro, false);
  assertEquals(entitlementFromSubscriber(A, null, NOW).pro, false);
});

Deno.test('isCurrent matches has_pro: expiry, grace period, lifetime', () => {
  const row = (expires_at: string | null, grace_until: string | null = null, pro = true) => ({ pro, expires_at, grace_until });
  assertEquals(isCurrent(row('2027-02-01T00:00:00Z'), NOW), true);
  assertEquals(isCurrent(row('2027-01-01T00:00:00Z'), NOW), false);
  assertEquals(isCurrent(row('2027-01-01T00:00:00Z', '2027-01-20T00:00:00Z'), NOW), true);
  assertEquals(isCurrent(row(null), NOW), true);
  assertEquals(isCurrent(row(null, null, false), NOW), false);
});

Deno.test('userIdsFromEvent collects account ids and skips anonymous ones', () => {
  assertEquals(
    userIdsFromEvent({
      event: { type: 'RENEWAL', app_user_id: A.toUpperCase(), original_app_user_id: '$RCAnonymousID:abc', aliases: [A, '$RCAnonymousID:abc'] },
    }),
    [A],
  );
  assertEquals(userIdsFromEvent({ event: { type: 'TRANSFER', transferred_from: [A], transferred_to: [B] } }), [A, B]);
  assertEquals(userIdsFromEvent({}), []);
  assertEquals(userIdsFromEvent(null), []);
});

Deno.test('isAuthorized needs the exact bearer secret', () => {
  assertEquals(isAuthorized('Bearer s3cret', 's3cret'), true);
  assertEquals(isAuthorized('Bearer s3cret!', 's3cret'), false);
  assertEquals(isAuthorized('s3cret', 's3cret'), false);
  assertEquals(isAuthorized(null, 's3cret'), false);
  // An unset secret must never accept anything.
  assertEquals(isAuthorized('Bearer ', undefined), false);
  assertEquals(isAuthorized('Bearer undefined', undefined), false);
});

function fakeDeps(states: Record<string, unknown>, opts: { fail?: boolean } = {}) {
  const saved: EntitlementRow[] = [];
  const events: PurchaseEventRow[] = [];
  const fetched: string[] = [];
  const deps: Deps = {
    fetchSubscriber(id) {
      fetched.push(id);
      if (opts.fail) return Promise.reject(new Error('RevenueCat answered 503'));
      return Promise.resolve(states[id] ?? subscriber(null));
    },
    saveEntitlement(row) {
      saved.push(row);
      return Promise.resolve();
    },
    saveEvent(row) {
      if (!events.some((e) => e.id === row.id)) events.push(row);
      return Promise.resolve();
    },
    now: () => NOW,
  };
  return { deps, saved, fetched, events };
}

const post = (body: unknown, auth: string | null = 'Bearer s3cret') =>
  new Request('http://localhost/revenuecat-webhook', {
    method: 'POST',
    headers: auth ? { Authorization: auth } : {},
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

Deno.test('webhook re-reads each user from RevenueCat and stores it', async () => {
  const { deps, saved, fetched, events } = fakeDeps({ [A]: subscriber({ expires_date: '2028-01-01T00:00:00Z', product_identifier: 'renewly_pro_annual' }) });
  const event = { event: { id: 'evt_1', type: 'INITIAL_PURCHASE', app_user_id: A, event_timestamp_ms: NOW.getTime() } };
  const res = await handleWebhook(post(event), { ...deps, secret: 's3cret' });
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { refreshed: 1 });
  assertEquals(fetched, [A]);
  assertEquals(saved.map((r) => [r.user_id, r.pro]), [[A, true]]);
  // A retried delivery is stored once.
  await handleWebhook(post(event), { ...deps, secret: 's3cret' });
  assertEquals(events.map((e) => [e.id, e.user_id, e.type]), [['evt_1', A, 'INITIAL_PURCHASE']]);
});

Deno.test('webhook refuses a wrong or missing secret, and bad requests', async () => {
  const { deps, saved, events } = fakeDeps({});
  const event = { event: { app_user_id: A } };
  assertEquals((await handleWebhook(post(event, 'Bearer nope'), { ...deps, secret: 's3cret' })).status, 401);
  assertEquals((await handleWebhook(post(event, null), { ...deps, secret: 's3cret' })).status, 401);
  assertEquals((await handleWebhook(post(event), { ...deps, secret: undefined })).status, 401);
  assertEquals((await handleWebhook(post('{not json'), { ...deps, secret: 's3cret' })).status, 400);
  assertEquals((await handleWebhook(new Request('http://localhost/', { method: 'GET' }), { ...deps, secret: 's3cret' })).status, 405);
  assertEquals(saved.length, 0);
  assertEquals(events.length, 0);
});

Deno.test('webhook asks RevenueCat to retry when it cannot refresh', async () => {
  const { deps } = fakeDeps({}, { fail: true });
  const res = await handleWebhook(post({ event: { app_user_id: A } }), { ...deps, secret: 's3cret' });
  assertEquals(res.status, 500);
});

Deno.test('webhook ignores events about anonymous users', async () => {
  const { deps, fetched } = fakeDeps({});
  const res = await handleWebhook(post({ event: { app_user_id: '$RCAnonymousID:xyz' } }), { ...deps, secret: 's3cret' });
  assertEquals(res.status, 200);
  assertEquals(fetched, []);
});

Deno.test('refresh works only for the signed-in user and reports their Pro state', async () => {
  const { deps, fetched } = fakeDeps({ [A]: subscriber({ expires_date: '2028-01-01T00:00:00Z' }) });
  const userIdFrom = (req: Request) => Promise.resolve(req.headers.get('Authorization') === 'Bearer user-a-token' ? A : null);
  const req = (auth?: string) => new Request('http://localhost/refresh-entitlement', { method: 'POST', headers: auth ? { Authorization: auth } : {} });

  const ok = await handleRefresh(req('Bearer user-a-token'), { ...deps, userIdFrom });
  assertEquals(ok.status, 200);
  assertEquals(await ok.json(), { pro: true, expires_at: '2028-01-01T00:00:00Z' });
  assertEquals(ok.headers.get('Access-Control-Allow-Origin'), '*');
  assertEquals(fetched, [A]);

  assertEquals((await handleRefresh(req(), { ...deps, userIdFrom })).status, 401);
  const preflight = await handleRefresh(new Request('http://localhost/', { method: 'OPTIONS' }), { ...deps, userIdFrom });
  assertEquals(preflight.status, 204);
});

Deno.test('refresh reports a RevenueCat outage as 502', async () => {
  const { deps } = fakeDeps({}, { fail: true });
  const res = await handleRefresh(new Request('http://localhost/', { method: 'POST' }), { ...deps, userIdFrom: () => Promise.resolve(A) });
  assertEquals(res.status, 502);
});
