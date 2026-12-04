import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { BookingCard } from '@/components/booking/BookingCard';
import { AppText, EmptyState, Screen, Segmented } from '@/components/ui';
import { useBarberBookingActions } from '@/hooks/useBarberBookingActions';
import { isUpcoming } from '@/lib/bookingRules';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useBarberId } from '@/hooks/useBarberId';
import { useAppState } from '@/state/AppState';
import { colors, spacing } from '@/theme';

type Tab = 'requests' | 'upcoming' | 'past';

export default function BarberSchedule() {
  const barberId = useBarberId();
  const { dataVersion } = useAppState();
  const [tab, setTab] = useState<Tab>('requests');
  const { data, loading, error, reload } = useAsync(() => api.getBarberBookings(barberId), [barberId, dataVersion]);
  const { actionsFor } = useBarberBookingActions();

  const groups = useMemo(() => {
    const list = data ?? [];
    const asc = (a: { startsAt: string }, b: { startsAt: string }) => a.startsAt.localeCompare(b.startsAt);
    return {
      requests: list.filter((b) => b.status === 'pending' && isUpcoming(b)).sort(asc),
      upcoming: list.filter((b) => b.status === 'confirmed' && isUpcoming(b)).sort(asc),
      past: list.filter((b) => !isUpcoming(b)).sort((a, b) => asc(b, a)),
    };
  }, [data]);
  const list = groups[tab];

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.md }}>
        <AppText variant="title">Bookings</AppText>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { key: 'requests', label: 'Requests', count: groups.requests.length },
            { key: 'upcoming', label: 'Upcoming', count: groups.upcoming.length },
            { key: 'past', label: 'Past' },
          ]}
        />
        {loading && !data ? (
          <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
        ) : error && !data ? (
          <EmptyState icon="cloud-offline-outline" title="Couldn't load bookings" message={error.message} actionLabel="Try again" onAction={reload} />
        ) : list.length === 0 ? (
          <EmptyState
            icon={tab === 'requests' ? 'mail-open-outline' : 'calendar-clear-outline'}
            title={tab === 'requests' ? 'No pending requests' : tab === 'upcoming' ? 'No upcoming appointments' : 'No past bookings'}
          />
        ) : (
          list.map((b) => <BookingCard key={b.id} booking={b} counterpartName={b.customerName} actions={actionsFor(b)} />)
        )}
      </View>
    </Screen>
  );
}
