import type { UserRole } from '@/types/models';

/** Landing route for each role. Admins use the separate web dashboard (Phase 10). */
export function homeForRole(role: UserRole | null): '/' | '/home' | '/dashboard' {
  if (role === 'customer') return '/home';
  if (role === 'barber') return '/dashboard';
  return '/';
}
