import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from 'react';

/**
 * Client-only UI state. Who is signed in lives in `Session`; server data is fetched via `api`.
 */
interface AppState {
  recentlyViewed: string[];
  /** Incremented after mutations so screens can refetch. */
  dataVersion: number;
  markViewed(barberId: string): void;
  invalidate(): void;
}

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [recentlyViewed, setRecent] = useState<string[]>([]);
  const [dataVersion, setVersion] = useState(0);

  const markViewed = useCallback((id: string) => {
    setRecent((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 10));
  }, []);
  const invalidate = useCallback(() => setVersion((v) => v + 1), []);

  const value = useMemo<AppState>(() => ({ recentlyViewed, dataVersion, markViewed, invalidate }), [recentlyViewed, dataVersion, markViewed, invalidate]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppState(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppState must be used inside AppStateProvider');
  return v;
}
