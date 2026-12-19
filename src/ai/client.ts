// The app side of the AI features. The model is only ever called by the
// ai-advisor and scan-receipt Edge Functions, which hold the API key and check
// Pro and the monthly allowance; the app sends its request with the user's
// session and shows what comes back.
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import { describeCycle } from '../lib/billing';
import { toInputString } from '../lib/money';
import type { Subscription } from '../lib/types';
import { supabase } from '../sync/supabase';
import type { ScannedReceipt } from './receipt';

export type AiFeature = 'ai_advisor' | 'receipt_scanner';

export type AiErrorCode =
  | 'not_configured' // no Supabase in this build
  | 'signed_out'
  | 'pro_required'
  | 'usage_limit'
  | 'refused' // the model declined the request
  | 'ai_failed' // the model or the server failed; the use was given back
  | 'offline'
  | 'bad_request';

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    /** Uses left this month, when the server said. */
    readonly remaining?: number,
  ) {
    super(code);
  }
}

const STATUS: Record<number, AiErrorCode> = { 400: 'bad_request', 401: 'signed_out', 402: 'pro_required', 422: 'refused', 429: 'usage_limit' };

export async function errorFromResponse(error: unknown): Promise<AiError> {
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response;
    let remaining: number | undefined;
    try {
      const body = await res.json();
      if (typeof body?.remaining === 'number') remaining = body.remaining;
    } catch {
      // No JSON body.
    }
    return new AiError(STATUS[res.status] ?? 'ai_failed', remaining);
  }
  if (error instanceof FunctionsFetchError) return new AiError('offline');
  return new AiError('ai_failed');
}

async function call<T>(name: string, body: Record<string, unknown>): Promise<{ result: T; remaining: number }> {
  if (!supabase) throw new AiError('not_configured');
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) throw new AiError('signed_out');
  const { data, error } = await supabase.functions.invoke<{ result: T; remaining: number }>(name, { body });
  if (error) throw await errorFromResponse(error);
  if (!data) throw new AiError('ai_failed');
  return data;
}

/** What the advisor gets about each subscription: no notes, payment method or links. */
export function advisorSubscriptions(subscriptions: Subscription[]) {
  return subscriptions
    .filter((s) => s.status !== 'cancelled')
    .slice(0, 300)
    .map((s) => ({
      name: s.name,
      category: s.category,
      amount: Number(toInputString(s.amountMinor, s.currency)),
      currency: s.currency,
      cycle: describeCycle(s.cycle) + (s.isTrial ? ' (free trial until next date)' : ''),
      next_date: s.nextDate,
      status: s.status,
    }));
}

export function askAdvisor(input: { question: string; subscriptions: Subscription[]; currency: string; language: string; today: string }) {
  return call<string>('ai-advisor', {
    question: input.question,
    subscriptions: advisorSubscriptions(input.subscriptions),
    currency: input.currency,
    language: input.language,
    today: input.today,
  });
}

export function scanReceipt(image: { base64: string; mediaType: 'image/jpeg' | 'image/png' }) {
  return call<ScannedReceipt>('scan-receipt', { media_type: image.mediaType, data: image.base64 });
}

export interface FeatureUsage {
  feature: AiFeature | 'financial_reports';
  used: number;
  allowance: number;
  resetsOn: string;
}

/** This month's uses per feature for the signed-in user, or null when signed out or offline. */
export async function loadUsage(): Promise<FeatureUsage[] | null> {
  if (!supabase) return null;
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) return null;
  const { data, error } = await supabase.rpc('feature_usage_summary');
  if (error || !Array.isArray(data)) return null;
  return data.map((r: { feature: FeatureUsage['feature']; used: number; allowance: number; resets_on: string }) => ({
    feature: r.feature,
    used: r.used,
    allowance: r.allowance,
    resetsOn: r.resets_on,
  }));
}
