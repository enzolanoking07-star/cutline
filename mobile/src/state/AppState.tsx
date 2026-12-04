import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { DEMO_BARBER_ID, DEMO_CUSTOMER_ID } from '@/data/mockData';
import type { UserRole } from '@/types/models';

/**
 * Lightweight app-wide session state. In Phase 5 `role` and the IDs come from the
 * Supabase session + `profiles.role` (which is enforced server-side by RLS, never trusted
 * from the client). Server data is fetched via `api`, not stored here.
 */
interface AppState {
  role: UserRole | null;
  customerId: string;
  barberId: string;
  recentlyViewed: string[];
  /** Incremented after mutations so screens can refetch. */
  dataVersion: number;
  signInAs(role: UserRole): void;
  signOut(): void;
  markViewed(barberId: string): void;
  invalidate(): void;
}

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<UserRole | null>(null);
  const [recentlyViewed, setRecent] = useState<string[]>([]);
  const [dataVersion, setVersion] = useState(0);

  const markViewed = useCallback((id: string) => {
    setRecent((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 10));
  }, []);
  const invalidate = useCallback(() => setVersion((v) => v + 1), []);

  const value = useMemo<AppState>(
    () => ({
      role,
      customerId: DEMO_CUSTOMER_ID,
      barberId: DEMO_BARBER_ID,
      recentlyViewed,
      dataVersion,
      signInAs: setRole,
      signOut: () => setRole(null),
      markViewed,
      invalidate,
    }),
    [role, recentlyViewed, dataVersion, markViewed, invalidate],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppState(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppState must be used inside AppStateProvider');
  return v;
}
