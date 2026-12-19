// Daily exchange rates: fetched from the free rates service and stored in
// public.exchange_rates for the app. Called once a day by a scheduled job
// (see README) with the CRON_SECRET, never by the app.

export const RATES_URL = 'https://open.er-api.com/v6/latest/USD';

export interface RateRow {
  currency: string;
  per_usd: number;
  rates_date: string;
}

export interface RatesDeps {
  /** The rates service's JSON answer. Throws when it can't be reached. */
  fetchRates(): Promise<unknown>;
  saveRates(rows: RateRow[]): Promise<void>;
  secret: string | undefined;
}

/** Rows from open.er-api.com's answer, or null when it isn't a usable USD-based table. */
export function rowsFromService(body: unknown): RateRow[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as { result?: unknown; base_code?: unknown; time_last_update_unix?: unknown; rates?: unknown };
  if (b.result !== 'success' || b.base_code !== 'USD' || typeof b.rates !== 'object' || b.rates === null) return null;
  if (typeof b.time_last_update_unix !== 'number') return null;
  const date = new Date(b.time_last_update_unix * 1000).toISOString().slice(0, 10);
  const rows = Object.entries(b.rates as Record<string, unknown>)
    .filter(([code, v]) => /^[A-Z]{3}$/.test(code) && typeof v === 'number' && Number.isFinite(v) && v > 0)
    .map(([currency, v]) => ({ currency, per_usd: currency === 'USD' ? 1 : (v as number), rates_date: date }));
  // A short table means a broken answer; keep yesterday's rates instead.
  return rows.length >= 20 && rows.some((r) => r.currency === 'USD') ? rows : null;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function handleRefreshRates(req: Request, deps: RatesDeps): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!deps.secret || req.headers.get('Authorization') !== `Bearer ${deps.secret}`) return json({ error: 'unauthorized' }, 401);
  let body: unknown;
  try {
    body = await deps.fetchRates();
  } catch (e) {
    console.error('refresh-rates: rates service failed', e);
    return json({ error: 'rates service unavailable' }, 502);
  }
  const rows = rowsFromService(body);
  if (!rows) return json({ error: 'unusable answer from the rates service' }, 502);
  try {
    await deps.saveRates(rows);
  } catch (e) {
    console.error('refresh-rates: save failed', e);
    return json({ error: 'save failed' }, 500);
  }
  return json({ saved: rows.length, date: rows[0].rates_date });
}
