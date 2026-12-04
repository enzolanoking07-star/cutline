import { DependencyList, useCallback, useEffect, useRef, useState } from 'react';

interface State<T> {
  key?: string;
  data?: T;
  error?: Error;
}

/**
 * Minimal async loader with loading/error state and manual reload.
 * `deps` works like useEffect deps: the loader re-runs when any of them change.
 * Previous data stays visible while reloading (no flicker on pull-to-refresh).
 * (Phase 4 may replace this with TanStack Query for caching and retries.)
 */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<State<T>>({});
  const requestKey = `${JSON.stringify(deps)}#${nonce}`;

  useEffect(() => {
    let active = true;
    fnRef
      .current()
      .then((data) => active && setState({ key: requestKey, data }))
      .catch((error: Error) => active && setState((s) => ({ key: requestKey, data: s.data, error })));
    return () => {
      active = false;
    };
  }, [requestKey]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  return { data: state.data, error: state.error, loading: state.key !== requestKey, reload };
}
