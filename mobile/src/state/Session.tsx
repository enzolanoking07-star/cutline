import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { pushPreference } from '@/services/pushTokens';
import { api } from '@/services';
import { auth, AuthUser } from '@/services/auth';
import type { SessionContext, UserRole } from '@/types/models';

/**
 * The signed-in user and their role. The role comes from the server (profiles.role
 * via get_my_context) and is only used here for navigation; every data access is
 * authorised again by RLS / database functions.
 */
type Status = 'loading' | 'signedOut' | 'signedIn';

interface SessionState {
  status: Status;
  user: AuthUser | null;
  context: SessionContext | null;
  /** Set when signed in but the account context could not be loaded. */
  error: string | null;
}

interface SessionValue extends SessionState {
  role: UserRole | null;
  barberId: string | undefined;
  /** Re-reads the account context (after onboarding or profile edits). */
  refresh(): Promise<SessionContext | null>;
  /** Loads the context for a just-signed-in user and returns it (for post-sign-in navigation). */
  completeSignIn(user: AuthUser): Promise<SessionContext | null>;
  signOut(): Promise<void>;
}

const Ctx = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading', user: null, context: null, error: null });
  const inflight = useRef<{ id: string; p: Promise<SessionContext | null> } | null>(null);

  const load = useCallback((user: AuthUser | null, force = false): Promise<SessionContext | null> => {
    if (!user) {
      inflight.current = null;
      setState({ status: 'signedOut', user: null, context: null, error: null });
      return Promise.resolve(null);
    }
    if (!force && inflight.current?.id === user.id) return inflight.current.p;
    const p = api.getMyContext().then(
      (context) => {
        setState({ status: 'signedIn', user, context, error: context ? null : 'Ditt konto kunde inte hittas.' });
        return context;
      },
      () => {
        inflight.current = null;
        setState({ status: 'signedIn', user, context: null, error: 'Kunde inte läsa in ditt konto. Kontrollera anslutningen.' });
        return null;
      },
    );
    inflight.current = { id: user.id, p };
    return p;
  }, []);

  useEffect(() => {
    let active = true;
    auth.getUser().then(
      (u) => {
        if (active) load(u);
      },
      () => {
        if (active) load(null);
      },
    );
    // Defer: Supabase recommends not awaiting other calls inside the auth callback.
    const unsubscribe = auth.onChange((u) =>
      setTimeout(() => {
        if (active) load(u);
      }, 0),
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [load]);

  const refresh = useCallback(() => load(state.user, true), [load, state.user]);
  const completeSignIn = useCallback((u: AuthUser) => load(u), [load]);
  const signOut = useCallback(async () => {
    await pushPreference.detach();
    await auth.signOut();
    await load(null);
  }, [load]);

  const value = useMemo<SessionValue>(
    () => ({
      ...state,
      role: state.context?.role ?? null,
      barberId: state.context?.barberId,
      refresh,
      completeSignIn,
      signOut,
    }),
    [state, refresh, completeSignIn, signOut],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession must be used inside SessionProvider');
  return v;
}
