// Sign in with Apple token revocation, which Apple requires when a user
// deletes their account. Plain WebCrypto and fetch, so it can be tested
// with a throwaway key and a fake fetch.

export interface AppleConfig {
  /** Apple Developer team id. */
  teamId: string;
  /** Id of the "Sign in with Apple" key (.p8) in the developer account. */
  keyId: string;
  /** The .p8 file's contents (PKCS#8 PEM). */
  privateKey: string;
  /** Whose tokens these are: the app's bundle id for native sign-in. */
  clientId: string;
}

const APPLE = 'https://appleid.apple.com';

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlJson = (v: unknown) => b64url(new TextEncoder().encode(JSON.stringify(v)));

function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  // Secrets often arrive with literal "\n"s instead of line breaks.
  const body = pem.replace(/\\n/g, '\n').replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(body), (ch) => ch.charCodeAt(0));
}

/**
 * The client secret Apple's token endpoints take: a short-lived JWT signed
 * with the developer key (ES256).
 */
export async function appleClientSecret(cfg: AppleConfig, now: Date): Promise<string> {
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(cfg.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const iat = Math.floor(now.getTime() / 1000);
  const input = `${b64urlJson({ alg: 'ES256', kid: cfg.keyId, typ: 'JWT' })}.${b64urlJson({
    iss: cfg.teamId,
    iat,
    exp: iat + 300,
    aud: APPLE,
    sub: cfg.clientId,
  })}`;
  // WebCrypto gives the raw r||s signature, which is what JWS wants.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(input)));
  return `${input}.${b64url(sig)}`;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

async function post(fetchFn: Fetch, path: string, form: Record<string, string>): Promise<Response> {
  return await fetchFn(`${APPLE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
}

/**
 * Trades the app's fresh authorization code for the user's tokens, then
 * revokes them, which ends the app's Sign in with Apple link for that user.
 */
export async function revokeAppleAuthorization(code: string, cfg: AppleConfig, fetchFn: Fetch, now: Date): Promise<void> {
  const client_secret = await appleClientSecret(cfg, now);
  const tokenRes = await post(fetchFn, '/auth/token', { client_id: cfg.clientId, client_secret, code, grant_type: 'authorization_code' });
  if (!tokenRes.ok) throw new Error(`Apple token exchange failed (${tokenRes.status}): ${await tokenRes.text()}`);
  const tokens = (await tokenRes.json()) as { refresh_token?: string; access_token?: string };
  const [token, hint] = tokens.refresh_token
    ? [tokens.refresh_token, 'refresh_token']
    : tokens.access_token
      ? [tokens.access_token, 'access_token']
      : [null, null];
  if (!token || !hint) throw new Error('Apple returned no token to revoke');
  const revokeRes = await post(fetchFn, '/auth/revoke', { client_id: cfg.clientId, client_secret, token, token_type_hint: hint });
  if (!revokeRes.ok) throw new Error(`Apple revoke failed (${revokeRes.status}): ${await revokeRes.text()}`);
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** POST {code} from the signed-in app just before it deletes the account. */
export async function handleAppleRevoke(
  req: Request,
  deps: { userIdFrom(req: Request): Promise<string | null>; revoke(code: string): Promise<void> },
): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!(await deps.userIdFrom(req))) return json({ error: 'unauthorized' }, 401);
  let code: unknown;
  try {
    code = ((await req.json()) as { code?: unknown })?.code;
  } catch {
    return json({ error: 'invalid JSON' }, 400);
  }
  if (typeof code !== 'string' || !code || code.length > 1024) return json({ error: 'missing code' }, 400);
  try {
    await deps.revoke(code);
  } catch (e) {
    console.error(e);
    return json({ error: 'Apple could not revoke the sign-in' }, 502);
  }
  return json({ revoked: true });
}
