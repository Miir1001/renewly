import { appleClientSecret, handleAppleRevoke, revokeAppleAuthorization, type AppleConfig } from './apple.ts';

function assert(cond: unknown, msg = 'assertion failed'): asserts cond {
  if (!cond) throw new Error(msg);
}
function assertEquals(a: unknown, b: unknown) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`expected ${y}, got ${x}`);
}

const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const decode = (s: string) => JSON.parse(new TextDecoder().decode(fromB64url(s)));

/** A throwaway P-256 key in the same PEM shape as Apple's .p8 file. */
async function testKey() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const b64 = btoa(String.fromCharCode(...der)).replace(/(.{64})/g, '$1\n');
  return { pem: `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n`, publicKey: pair.publicKey };
}

const NOW = new Date('2026-12-17T12:00:00Z');
const cfg = (privateKey: string): AppleConfig => ({ teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey, clientId: 'app.renewly' });

Deno.test('the client secret is an ES256 JWT Apple can verify', async () => {
  const { pem, publicKey } = await testKey();
  // Also accepts the key with escaped line breaks, as secrets often store it.
  for (const key of [pem, pem.replace(/\n/g, '\\n')]) {
    const jwt = await appleClientSecret(cfg(key), NOW);
    const [h, p, s] = jwt.split('.');
    assertEquals(decode(h), { alg: 'ES256', kid: 'KEY1234567', typ: 'JWT' });
    const iat = NOW.getTime() / 1000;
    assertEquals(decode(p), { iss: 'TEAM123456', iat, exp: iat + 300, aud: 'https://appleid.apple.com', sub: 'app.renewly' });
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, fromB64url(s), new TextEncoder().encode(`${h}.${p}`));
    assert(ok, 'signature does not verify');
  }
});

function fakeApple(responses: Record<string, Response>) {
  const calls: { url: string; form: Record<string, string> }[] = [];
  const fetchFn = (url: string, init: RequestInit) => {
    calls.push({ url, form: Object.fromEntries(new URLSearchParams(String(init.body))) });
    return Promise.resolve(responses[url] ?? new Response('not found', { status: 404 }));
  };
  return { calls, fetchFn };
}

Deno.test('revoking trades the code for tokens, then revokes the refresh token', async () => {
  const { pem } = await testKey();
  const { calls, fetchFn } = fakeApple({
    'https://appleid.apple.com/auth/token': Response.json({ access_token: 'at', refresh_token: 'rt' }),
    'https://appleid.apple.com/auth/revoke': new Response(null, { status: 200 }),
  });
  await revokeAppleAuthorization('the-code', cfg(pem), fetchFn, NOW);
  assertEquals(calls.map((c) => c.url), ['https://appleid.apple.com/auth/token', 'https://appleid.apple.com/auth/revoke']);
  assertEquals({ ...calls[0].form, client_secret: '-' }, { client_id: 'app.renewly', client_secret: '-', code: 'the-code', grant_type: 'authorization_code' });
  assertEquals({ ...calls[1].form, client_secret: '-' }, { client_id: 'app.renewly', client_secret: '-', token: 'rt', token_type_hint: 'refresh_token' });
  assert(calls[0].form.client_secret.split('.').length === 3);
});

Deno.test('revoking fails loudly when Apple refuses', async () => {
  const { pem } = await testKey();
  const { fetchFn } = fakeApple({ 'https://appleid.apple.com/auth/token': Response.json({ error: 'invalid_grant' }, { status: 400 }) });
  let message = '';
  await revokeAppleAuthorization('used-code', cfg(pem), fetchFn, NOW).catch((e) => (message = e.message));
  assert(message.includes('400') && message.includes('invalid_grant'), message);
});

const post = (body: string, auth = true) =>
  new Request('http://localhost/apple-revoke', { method: 'POST', body, headers: auth ? { Authorization: 'Bearer user-jwt' } : {} });

Deno.test('the handler revokes for signed-in users only', async () => {
  const revoked: string[] = [];
  const deps = {
    userIdFrom: (r: Request) => Promise.resolve(r.headers.get('Authorization') ? 'user-1' : null),
    revoke: (code: string) => (code === 'bad' ? Promise.reject(new Error('Apple said no')) : Promise.resolve(void revoked.push(code))),
  };
  assertEquals((await handleAppleRevoke(post('{"code":"c1"}'), deps)).status, 200);
  assertEquals(revoked, ['c1']);
  assertEquals((await handleAppleRevoke(post('{"code":"c1"}', false), deps)).status, 401);
  assertEquals((await handleAppleRevoke(post('{}'), deps)).status, 400);
  assertEquals((await handleAppleRevoke(post('nope'), deps)).status, 400);
  assertEquals((await handleAppleRevoke(new Request('http://localhost/apple-revoke'), deps)).status, 405);
  const originalError = console.error;
  console.error = () => {};
  try {
    assertEquals((await handleAppleRevoke(post('{"code":"bad"}'), deps)).status, 502);
  } finally {
    console.error = originalError;
  }
  assertEquals(revoked, ['c1']);
});
