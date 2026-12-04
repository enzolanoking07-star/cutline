import { useSession } from '@/state/Session';

/** The signed-in barber's profile id. Use inside the (barber) group, whose layout guarantees it. */
export function useBarberId(): string {
  return useSession().barberId ?? '';
}
