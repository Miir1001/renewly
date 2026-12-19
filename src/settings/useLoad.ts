import { useCallback, useEffect, useState } from 'react';

export type Loaded<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'error'; message: string };

/** Runs `load` on mount and on `reload()`, with loading, ready and error states. */
export function useLoad<T>(load: () => Promise<T>): Loaded<T> & { reload: () => void } {
  const [result, setResult] = useState<Loaded<T>>({ state: 'loading' });
  const [run, setRun] = useState(0);
  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setResult({ state: 'ready', data }),
      (e: unknown) => live && setResult({ state: 'error', message: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [load, run]);
  const reload = useCallback(() => {
    setResult({ state: 'loading' });
    setRun((n) => n + 1);
  }, []);
  return { ...result, reload };
}
