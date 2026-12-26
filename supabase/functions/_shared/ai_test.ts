import { assertEquals } from 'jsr:@std/assert@1';

import { AiRefused, type AiDeps, type Receipt, handleAdvice, handleReceipt, parseAdvice, parseImage } from './ai.ts';

const USER = '00000000-0000-0000-0000-00000000000a';
const SUB = { name: 'Netflix', category: 'streaming', amount: 15.49, currency: 'USD', cycle: 'monthly', next_date: '2027-01-20', status: 'active' };
const RECEIPT: Receipt = {
  is_subscription: true,
  service_name: 'Spotify Premium',
  amount: 11.99,
  currency: 'USD',
  billing_cycle: 'monthly',
  charge_date: '2027-01-02',
  next_renewal_date: null,
  is_trial: false,
  notes: null,
};

function fakeDeps(over: Partial<AiDeps> = {}) {
  const log: string[] = [];
  const deps: AiDeps = {
    userIdFrom: (req) => Promise.resolve(req.headers.get('Authorization') ? USER : null),
    consume: (_req, feature) => {
      log.push(`consume ${feature}`);
      return Promise.resolve({ ok: true, remaining: 29 });
    },
    refund: (user, feature) => {
      log.push(`refund ${user} ${feature}`);
      return Promise.resolve();
    },
    advise: (input) => Promise.resolve(`advice for ${input.subscriptions.length}`),
    readReceipt: () => Promise.resolve(RECEIPT),
    ...over,
  };
  return { deps, log };
}

const post = (body: unknown, auth = true) =>
  new Request('http://x/ai-advisor', {
    method: 'POST',
    headers: auth ? { Authorization: 'Bearer t', 'Content-Type': 'application/json' } : {},
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

Deno.test('advice: answers and reports the remaining uses', async () => {
  const { deps, log } = fakeDeps();
  const res = await handleAdvice(post({ question: 'What can I cancel?', subscriptions: [SUB], currency: 'USD', language: 'ru' }), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { result: 'advice for 1', remaining: 29 });
  assertEquals(log, ['consume ai_advisor']);
});

Deno.test('advice: signed-out callers are refused before anything is counted', async () => {
  const { deps, log } = fakeDeps();
  const res = await handleAdvice(post({ question: 'hi', subscriptions: [] }, false), deps);
  assertEquals(res.status, 401);
  assertEquals(log, []);
});

Deno.test('advice: bad input is refused before anything is counted', async () => {
  const { deps, log } = fakeDeps();
  assertEquals((await handleAdvice(post('not json'), deps)).status, 400);
  assertEquals((await handleAdvice(post({ question: '', subscriptions: [] }), deps)).status, 400);
  assertEquals((await handleAdvice(post({ question: 'x'.repeat(501), subscriptions: [] }), deps)).status, 400);
  assertEquals((await handleAdvice(post({ question: 'q', subscriptions: [{ ...SUB, currency: 'dollars' }] }), deps)).status, 400);
  assertEquals((await handleAdvice(post({ question: 'q', subscriptions: Array(301).fill(SUB) }), deps)).status, 400);
  assertEquals(log, []);
});

Deno.test('advice: free users get 402, users over the limit 429', async () => {
  const free = fakeDeps({ consume: () => Promise.resolve({ ok: false, reason: 'pro_required' }) });
  const res = await handleAdvice(post({ question: 'q', subscriptions: [] }), free.deps);
  assertEquals(res.status, 402);
  assertEquals(await res.json(), { error: 'pro_required' });
  const spent = fakeDeps({ consume: () => Promise.resolve({ ok: false, reason: 'usage_limit' }) });
  assertEquals((await handleAdvice(post({ question: 'q', subscriptions: [] }), spent.deps)).status, 429);
});

Deno.test('advice: a failed model call gives the use back', async () => {
  const { deps, log } = fakeDeps({ advise: () => Promise.reject(new Error('overloaded')) });
  const res = await handleAdvice(post({ question: 'q', subscriptions: [] }), deps);
  assertEquals(res.status, 502);
  assertEquals(await res.json(), { error: 'ai_failed', remaining: 30 });
  assertEquals(log, ['consume ai_advisor', `refund ${USER} ai_advisor`]);
});

Deno.test('advice: a declined request gives the use back', async () => {
  const { deps, log } = fakeDeps({ advise: () => Promise.reject(new AiRefused('no')) });
  const res = await handleAdvice(post({ question: 'q', subscriptions: [] }), deps);
  assertEquals(res.status, 422);
  assertEquals(log.at(-1), `refund ${USER} ai_advisor`);
});

Deno.test('advice: the database being down is a 503, nothing counted', async () => {
  const { deps } = fakeDeps({ consume: () => Promise.reject(new Error('down')) });
  assertEquals((await handleAdvice(post({ question: 'q', subscriptions: [] }), deps)).status, 503);
});

Deno.test('parseAdvice keeps only what the advice needs', () => {
  const input = parseAdvice({
    question: '  Which is the most expensive?  ',
    subscriptions: [{ ...SUB, amount: 15.499, notes: 'secret', payment_method: 'Visa 1234', next_date: 'soon' }],
    currency: 'eur',
    language: 'de',
    today: '2027-01-15',
  });
  assertEquals(input, {
    question: 'Which is the most expensive?',
    subscriptions: [{ ...SUB, amount: 15.5, next_date: '' }],
    currency: 'USD',
    language: 'en',
    today: '2027-01-15',
  });
});

Deno.test('parseAdvice keeps converted prices and the rates date, and rejects bad ones', () => {
  const input = parseAdvice({
    question: 'Total per month?',
    subscriptions: [{ ...SUB, currency: 'UZS', amount: 99000, converted_amount: 7.9234 }],
    currency: 'USD',
    rates_date: '2026-12-19',
  });
  assertEquals(typeof input === 'string' ? input : [input.subscriptions[0].converted_amount, input.rates_date], [7.92, '2026-12-19']);
  assertEquals(parseAdvice({ question: 'q', subscriptions: [{ ...SUB, converted_amount: -1 }] }), 'invalid subscription');
  assertEquals(parseAdvice({ question: 'q', subscriptions: [{ ...SUB, converted_amount: '7' }] }), 'invalid subscription');
  const plain = parseAdvice({ question: 'q', subscriptions: [SUB], rates_date: 'yesterday' });
  assertEquals(typeof plain === 'string' ? plain : ['rates_date' in plain, 'converted_amount' in plain.subscriptions[0]], [false, false]);
});

Deno.test('receipt: reads the image', async () => {
  const { deps, log } = fakeDeps();
  const res = await handleReceipt(post({ media_type: 'image/jpeg', data: 'aGVsbG8=' }), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { result: RECEIPT, remaining: 29 });
  assertEquals(log, ['consume receipt_scanner']);
});

Deno.test('parseImage checks type, size and encoding', () => {
  assertEquals(parseImage({ media_type: 'application/pdf', data: 'aGVsbG8=' }), 'unsupported image type');
  assertEquals(parseImage({ media_type: 'image/png', data: '' }), 'image is required');
  assertEquals(parseImage({ media_type: 'image/png', data: 'not base64!' }), 'image is not base64');
  assertEquals(parseImage({ media_type: 'image/png', data: 'A'.repeat(8_000_001) }), 'image is too large');
  assertEquals(parseImage({ media_type: 'image/png', data: 'aGVsbG8=' }), { media_type: 'image/png', data: 'aGVsbG8=' });
});

Deno.test('CORS preflight is answered without signing in', async () => {
  const { deps } = fakeDeps();
  const res = await handleReceipt(new Request('http://x', { method: 'OPTIONS' }), deps);
  assertEquals(res.status, 204);
  assertEquals(res.headers.get('Access-Control-Allow-Origin'), '*');
});
