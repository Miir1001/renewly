import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { convertedCurrencies, needsRefresh, type Rates, type Reported, toReporting } from '../lib/fx';
import { useStore } from '../state/store';
import { fetchRates, loadCachedRates } from './rates';

interface Fx {
  rates: Rates | null;
  /** True while the first rates are being looked up. */
  loading: boolean;
}

const FxContext = createContext<Fx>({ rates: null, loading: false });

/** Keeps exchange rates loaded: the device's copy at once, then a refresh when it's over 12 hours old. */
export function FxProvider({ children }: { children: React.ReactNode }) {
  const [rates, setRates] = useState<Rates | null>(null);
  const [loading, setLoading] = useState(true);
  const current = useRef<Rates | null>(null);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current || !needsRefresh(current.current, new Date())) return;
    busy.current = true;
    try {
      const fresh = await fetchRates();
      if (fresh) {
        current.current = fresh;
        setRates(fresh);
      }
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    let live = true;
    loadCachedRates()
      .then((cached) => {
        if (!live) return;
        current.current = cached;
        if (cached) setRates(cached);
        return refresh();
      })
      .finally(() => live && setLoading(false));
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void refresh());
    return () => {
      live = false;
      sub.remove();
    };
  }, [refresh]);

  const value = useMemo(() => ({ rates, loading }), [rates, loading]);
  return <FxContext.Provider value={value}>{children}</FxContext.Provider>;
}

export function useRates(): Fx {
  return useContext(FxContext);
}

/**
 * The subscriptions with amounts in the reporting currency where a rate is
 * known, for totals and comparisons, plus which currencies were converted.
 */
export function useReporting(): { subs: Reported[]; currency: string; rates: Rates | null; converted: string[] } {
  const { subscriptions, preferences } = useStore();
  const { rates } = useRates();
  const currency = preferences.currency;
  return useMemo(() => {
    const subs = toReporting(subscriptions, currency, rates);
    return { subs, currency, rates, converted: convertedCurrencies(subs) };
  }, [subscriptions, currency, rates]);
}
