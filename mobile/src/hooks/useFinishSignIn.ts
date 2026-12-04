import { router } from 'expo-router';
import { useCallback } from 'react';
import { homeForRole } from '@/components/navigation/roleHome';
import { safeRedirect } from '@/lib/redirect';
import type { AuthUser } from '@/services/auth';
import { useSession } from '@/state/Session';

/**
 * After a successful sign-in / verification: load the server-side context, then
 * leave the auth screens. A `redirect` (e.g. back to a booking) is honoured for
 * customers only, and only if it is an in-app path.
 */
export function useFinishSignIn(redirect: unknown) {
  const { completeSignIn } = useSession();
  return useCallback(
    async (user: AuthUser) => {
      const ctx = await completeSignIn(user);
      const safe = safeRedirect(redirect);
      const target = ctx?.role === 'customer' && safe ? safe : homeForRole(ctx?.role ?? null, ctx);
      if (router.canDismiss()) router.dismissAll();
      router.replace(target as never);
    },
    [completeSignIn, redirect],
  );
}
