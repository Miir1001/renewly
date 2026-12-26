// Where the app gets exchange rates: the Renewly server's exchange_rates table
// (filled once a day by the refresh-rates function) when Supabase is set up,
// otherwise straight from the free rates service. Either way the last good
// rates are kept on the device, so totals still convert offline.
import AsyncStorage from '@react-native-async-storage/async-storage';

import { isStale, parseApiRates, parseTableRates, type Rates } from '../lib/fx';
import { todayISO } from '../lib/dates';
import { supabase } from '../sync/supabase';

export const RATES_URL = 'https://open.er-api.com/v6/latest/USD';
/** The rates service asks apps that use it to credit it. */
export const RATES_CREDIT = { label: 'Rates by Exchange Rate API', url: 'https://www.exchangerate-api.com' };

const KEY = 'renewly/fx/v1';

export async function loadCachedRates(): Promise<Rates | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Rates) : null;
  } catch {
    return null;
  }
}

async function fromServer(now: Date): Promise<Rates | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('exchange_rates').select('currency, per_usd, rates_date');
  return error ? null : parseTableRates(data, now);
}

async function fromService(now: Date, fetchFn: typeof fetch): Promise<Rates | null> {
  const res = await fetchFn(RATES_URL);
  if (!res.ok) return null;
  return parseApiRates(await res.json(), now);
}

/** Fresh rates, saved on the device, or null when neither source answers. */
export async function fetchRates(now = new Date(), fetchFn: typeof fetch = fetch): Promise<Rates | null> {
  let rates: Rates | null = null;
  try {
    rates = await fromServer(now);
  } catch {
    rates = null;
  }
  // The server's copy may be missing (functions not deployed) or old (schedule not set up).
  if (!rates || isStale(rates, todayISO(now))) {
    try {
      rates = (await fromService(now, fetchFn)) ?? rates;
    } catch {
      // Offline: keep whatever the server gave, if anything.
    }
  }
  if (rates) await AsyncStorage.setItem(KEY, JSON.stringify(rates)).catch(() => {});
  return rates;
}
