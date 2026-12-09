import { useEffect, useState } from 'react';

export type AsyncState<T> =
  { status: 'loading' } | { status: 'success'; data: T } | { status: 'error'; error: Error };

interface Settled<T> {
  load: () => Promise<T>;
  state: AsyncState<T>;
}

/**
 * Runs `load` and tracks its result. Pass a stable function (wrap it in `useCallback`);
 * a new function identity triggers a reload.
 */
export function useAsync<T>(load: () => Promise<T>): AsyncState<T> {
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => {
        if (!cancelled) setSettled({ load, state: { status: 'success', data } });
      },
      (error: unknown) => {
        if (!cancelled) {
          const err = error instanceof Error ? error : new Error(String(error));
          setSettled({ load, state: { status: 'error', error: err } });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [load]);

  return settled && settled.load === load ? settled.state : { status: 'loading' };
}
