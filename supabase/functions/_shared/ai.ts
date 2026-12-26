// AI Advisor and receipt scanning: request handling with the outside world
// (the user's session, the usage quota and the AI model) passed in, so it can
// be tested without any of them. ai-advisor/index.ts and scan-receipt/index.ts
// wire in the real ones from claude.ts.
//
// Order matters: the request is checked first, then one use is counted on the
// server (Pro and the monthly allowance are enforced there, not in the app),
// then the model is called. If the model fails or declines, the use is given
// back, so nobody pays for an answer they didn't get.

export type AiFeature = 'ai_advisor' | 'receipt_scanner';

export type Consumed = { ok: true; remaining: number } | { ok: false; reason: 'pro_required' | 'usage_limit' };

/** One subscription as the app sends it. Only what the advice needs: no notes, no payment method. */
export interface SubscriptionInput {
  name: string;
  category: string;
  amount: number;
  currency: string;
  /** The price in the user's main currency, when the app had an exchange rate for it. */
  converted_amount?: number;
  cycle: string;
  next_date: string;
  status: string;
}

export interface AdviceInput {
  question: string;
  subscriptions: SubscriptionInput[];
  /** The currency the user reports in, e.g. USD. */
  currency: string;
  /** The day the exchange rates behind converted_amount are from, YYYY-MM-DD. */
  rates_date?: string;
  /** en, uz or ru: the language to answer in. */
  language: string;
  /** The user's today, YYYY-MM-DD. */
  today: string;
}

export const CYCLES = ['weekly', 'monthly', 'quarterly', 'semiannual', 'annual', 'other'] as const;

/** What the model read from a receipt. Anything it couldn't read is null. */
export interface Receipt {
  is_subscription: boolean;
  service_name: string | null;
  amount: number | null;
  currency: string | null;
  billing_cycle: (typeof CYCLES)[number] | null;
  charge_date: string | null;
  next_renewal_date: string | null;
  is_trial: boolean | null;
  notes: string | null;
}

export interface ImageInput {
  media_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  /** Base64, no data: prefix. */
  data: string;
}

/** The model declined the request. Not retried, not counted. */
export class AiRefused extends Error {}

export interface AiDeps {
  userIdFrom(req: Request): Promise<string | null>;
  /** Counts one use as the signed-in user (so the database checks Pro and the allowance). */
  consume(req: Request, feature: AiFeature): Promise<Consumed>;
  /** Gives one use back. */
  refund(userId: string, feature: AiFeature): Promise<void>;
  advise(input: AdviceInput): Promise<string>;
  readReceipt(image: ImageInput): Promise<Receipt>;
}

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

export const LIMITS = {
  question: 500,
  subscriptions: 300,
  /** About 6 MB of image once decoded. The app sends a resized JPEG well under this. */
  imageBase64: 8_000_000,
};

const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const LANGUAGES = ['en', 'uz', 'ru'];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isCurrency = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]{3}$/.test(v);

/** The advice request from the body, or an error message for a 400. */
export function parseAdvice(body: unknown): AdviceInput | string {
  if (!isObject(body)) return 'invalid body';
  const question = text(body.question, LIMITS.question + 1);
  if (!question) return 'question is required';
  if (question.length > LIMITS.question) return 'question is too long';
  if (!Array.isArray(body.subscriptions)) return 'subscriptions must be a list';
  if (body.subscriptions.length > LIMITS.subscriptions) return 'too many subscriptions';
  const subscriptions: SubscriptionInput[] = [];
  for (const s of body.subscriptions) {
    if (!isObject(s) || typeof s.amount !== 'number' || !Number.isFinite(s.amount) || s.amount < 0 || !isCurrency(s.currency)) {
      return 'invalid subscription';
    }
    const converted = s.converted_amount;
    if (converted !== undefined && (typeof converted !== 'number' || !Number.isFinite(converted) || converted < 0)) return 'invalid subscription';
    subscriptions.push({
      name: text(s.name, 80) || 'Unnamed',
      category: text(s.category, 40),
      amount: Math.round(s.amount * 100) / 100,
      currency: s.currency,
      ...(converted !== undefined ? { converted_amount: Math.round(converted * 100) / 100 } : {}),
      cycle: text(s.cycle, 40),
      next_date: isDate(s.next_date) ? s.next_date : '',
      status: text(s.status, 20),
    });
  }
  return {
    question,
    subscriptions,
    currency: isCurrency(body.currency) ? body.currency : 'USD',
    ...(isDate(body.rates_date) ? { rates_date: body.rates_date } : {}),
    language: typeof body.language === 'string' && LANGUAGES.includes(body.language) ? body.language : 'en',
    today: isDate(body.today) ? body.today : new Date().toISOString().slice(0, 10),
  };
}

/** The receipt image from the body, or an error message for a 400. */
export function parseImage(body: unknown): ImageInput | string {
  if (!isObject(body)) return 'invalid body';
  if (typeof body.media_type !== 'string' || !MEDIA_TYPES.includes(body.media_type)) return 'unsupported image type';
  if (typeof body.data !== 'string' || !body.data) return 'image is required';
  if (body.data.length > LIMITS.imageBase64) return 'image is too large';
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body.data)) return 'image is not base64';
  return { media_type: body.media_type as ImageInput['media_type'], data: body.data };
}

async function run<T>(
  req: Request,
  deps: AiDeps,
  feature: AiFeature,
  parse: (body: unknown) => T | string,
  call: (input: T) => Promise<unknown>,
): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const userId = await deps.userIdFrom(req);
  if (!userId) return json({ error: 'unauthorized' }, 401);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid JSON' }, 400);
  }
  const input = parse(body);
  if (typeof input === 'string') return json({ error: input }, 400);

  let used: Consumed;
  try {
    used = await deps.consume(req, feature);
  } catch (e) {
    console.error(`${feature}: could not count the use`, e);
    return json({ error: 'unavailable' }, 503);
  }
  if (!used.ok) return json({ error: used.reason }, used.reason === 'pro_required' ? 402 : 429);

  try {
    const result = await call(input);
    return json({ result, remaining: used.remaining });
  } catch (e) {
    await deps.refund(userId, feature).catch((r) => console.error(`${feature}: refund failed`, r));
    if (e instanceof AiRefused) return json({ error: 'refused', remaining: used.remaining + 1 }, 422);
    console.error(`${feature}: model call failed`, e);
    return json({ error: 'ai_failed', remaining: used.remaining + 1 }, 502);
  }
}

export function handleAdvice(req: Request, deps: AiDeps): Promise<Response> {
  return run(req, deps, 'ai_advisor', parseAdvice, (input) => deps.advise(input));
}

export function handleReceipt(req: Request, deps: AiDeps): Promise<Response> {
  return run(req, deps, 'receipt_scanner', parseImage, (image) => deps.readReceipt(image));
}
