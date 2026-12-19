import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';

/**
 * The signed-in barber's own profile, with the private street address and exact position
 * merged in (the public profile only carries a blanked address and rounded coordinates).
 */
export function useMyBarber() {
  const barberId = useSession().barberId ?? '';
  const { invalidate, dataVersion } = useAppState();
  const { data, loading } = useAsync(
    () =>
      barberId
        ? Promise.all([api.getBarber(barberId), api.getMyBarberLocation()]).then(([b, own]) =>
            b && own ? { ...b, address: own.address, location: own.location } : b,
          )
        : Promise.resolve(null),
    [barberId, dataVersion],
  );
  return { barber: data ?? null, loading, refresh: invalidate };
}
