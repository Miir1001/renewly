// The real outside world for ai.ts: the user's quota in the database and
// Claude. ANTHROPIC_API_KEY is a Supabase secret: it never reaches the app.
import Anthropic from 'npm:@anthropic-ai/sdk@1';
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { CYCLES, AiRefused, type AdviceInput, type AiDeps, type Consumed, type ImageInput, type Receipt } from './ai.ts';
import { admin, env, userIdFromRequest } from './deps.ts';

const MODEL = 'claude-opus-5-5';
// If the model declines for policy reasons, the API retries on its default
// fallback model instead of failing straight away.
const FALLBACK: Pick<Anthropic.Beta.Messages.MessageCreateParamsNonStreaming, 'betas' | 'fallbacks'> = {
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',
};

let client: Anthropic | null = null;
const claude = () => (client ??= new Anthropic({ apiKey: env('ANTHROPIC_API_KEY') }));

const LANGUAGE_NAMES: Record<string, string> = { en: 'English', uz: 'Uzbek (Latin script)', ru: 'Russian' };

const ADVISOR_SYSTEM = `You are the subscription advisor inside Renewly, an app that tracks a person's recurring subscriptions.
You get their subscription list and a question. Answer it from their data: name the subscriptions, amounts and dates that matter, and do the arithmetic (monthly and yearly totals, savings) carefully. Convert between billing cycles when comparing. A price in another currency may also show its approximate value in their main currency after "≈": use those for totals across currencies and say such totals are approximate. Never add up different currencies without that; list them separately.
Be practical and brief: a short answer, then at most a few concrete suggestions as a plain list. No more than about 180 words. Plain text only: no Markdown headings, tables or bold.
If you mention a cheaper plan or alternative from your general knowledge, say that prices change and they should check the current price. Don't claim to have cancelled, changed or looked up anything: you can only advise.
If the question has nothing to do with their subscriptions or spending, say briefly that you can only help with those.`;

function describe(input: AdviceInput): string {
  const rows = input.subscriptions.map(
    (s) =>
      `- ${s.name} | ${s.category || 'other'} | ${s.amount} ${s.currency}${s.converted_amount !== undefined ? ` (≈ ${s.converted_amount} ${input.currency})` : ''} ${s.cycle} | next ${s.next_date || 'unknown'} | ${s.status}`,
  );
  return [
    `Today is ${input.today}. Their main currency is ${input.currency}.` +
      (input.rates_date ? ` Amounts after "≈" are converted at exchange rates from ${input.rates_date}.` : ''),
    `Subscriptions (name | category | price and cycle | next payment | status):`,
    rows.length ? rows.join('\n') : '(none yet)',
  ].join('\n');
}

function textOf(message: Anthropic.Beta.Messages.BetaMessage): string {
  if (message.stop_reason === 'refusal') throw new AiRefused('declined');
  const out = message.content
    .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  if (!out) throw new Error(`empty answer (stop_reason ${message.stop_reason})`);
  return out;
}

async function advise(input: AdviceInput): Promise<string> {
  const message = await claude().beta.messages.create({
    ...FALLBACK,
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'medium' },
    system: ADVISOR_SYSTEM,
    messages: [
      {
        role: 'user',
        content: `${describe(input)}\n\nAnswer in ${LANGUAGE_NAMES[input.language] ?? 'English'}.\n\nTheir question:\n${input.question}`,
      },
    ],
  });
  return textOf(message);
}

const nullable = (type: string, extra: Record<string, unknown> = {}) => ({ anyOf: [{ type, ...extra }, { type: 'null' }] });

const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    is_subscription: { type: 'boolean', description: 'True if this is a receipt, invoice or confirmation for a recurring subscription.' },
    service_name: nullable('string', { description: 'The product or service, e.g. "Spotify Premium". Not the payment processor.' }),
    amount: nullable('number', { description: 'The recurring price charged, without the currency symbol.' }),
    currency: nullable('string', { description: 'ISO 4217 code, e.g. USD, EUR, UZS.' }),
    billing_cycle: nullable('string', { enum: [...CYCLES] }),
    charge_date: nullable('string', { description: 'Date of this charge, YYYY-MM-DD.' }),
    next_renewal_date: nullable('string', { description: 'Next renewal or billing date if printed, YYYY-MM-DD.' }),
    is_trial: nullable('boolean', { description: 'True if this starts a free trial.' }),
    notes: nullable('string', { description: 'One short line of anything else useful, e.g. the plan name.' }),
  },
  required: ['is_subscription', 'service_name', 'amount', 'currency', 'billing_cycle', 'charge_date', 'next_renewal_date', 'is_trial', 'notes'],
  additionalProperties: false,
};

async function readReceipt(image: ImageInput): Promise<Receipt> {
  const message = await claude().beta.messages.create({
    ...FALLBACK,
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: RECEIPT_SCHEMA } },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: image.media_type, data: image.data } },
          {
            type: 'text',
            text:
              'This is a photo or screenshot that should show a receipt, invoice or app store confirmation for a subscription. ' +
              'Read it and fill in the fields. Use null for anything that is not shown; never guess a price or a date. ' +
              'If it is not about a subscription, set is_subscription to false.',
          },
        ],
      },
    ],
  });
  const parsed = JSON.parse(textOf(message)) as Receipt;
  if (typeof parsed?.is_subscription !== 'boolean') throw new Error('receipt answer did not match the schema');
  return parsed;
}

/** Counts the use with the caller's own token, so consume_feature sees auth.uid() and checks their Pro. */
async function consume(req: Request, feature: string): Promise<Consumed> {
  const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data, error } = await asUser.rpc('consume_feature', { feature_name: feature });
  if (error?.code === 'RNW02') return { ok: false, reason: 'pro_required' };
  if (error?.code === 'RNW03') return { ok: false, reason: 'usage_limit' };
  if (error) throw error;
  return { ok: true, remaining: Number(data) };
}

async function refund(userId: string, feature: string): Promise<void> {
  const { error } = await admin.rpc('refund_feature', { p_user: userId, feature_name: feature, amount: 1 });
  if (error) throw error;
}

export const aiDeps: AiDeps = { userIdFrom: userIdFromRequest, consume, refund, advise, readReceipt };
