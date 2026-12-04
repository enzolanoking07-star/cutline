import type { SessionContext, UserRole } from '@/types/models';

type Home = '/' | '/home' | '/dashboard' | '/barber-onboarding' | '/admin-notice';

/** Landing route for a signed-in user. Admins use the separate web dashboard (Phase 10). */
export function homeForRole(role: UserRole | null, context?: SessionContext | null): Home {
  if (role === 'customer') return '/home';
  if (role === 'barber') return context && !context.barberId ? '/barber-onboarding' : '/dashboard';
  if (role === 'admin') return '/admin-notice';
  return '/';
}
