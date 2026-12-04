import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { BookingCard, BookingAction } from '@/components/booking/BookingCard';
import { AppText, EmptyState, Screen, Segmented } from '@/components/ui';
import { SignInPrompt } from '@/components/auth';
import { canCancel, FREE_CANCELLATION_HOURS, isUpcoming } from '@/lib/bookingRules';
import { confirm, notify } from '@/lib/confirm';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, spacing } from '@/theme';
import type { Booking } from '@/types/models';

type Tab = 'upcoming' | 'past';

export default function CustomerBookingsScreen() {
  const { status } = useSession();
  if (status !== 'signedIn') {
    return <SignInPrompt title="Your bookings" message="Sign in to see and manage your appointments." redirect="/bookings" />;
  }
  return <CustomerBookings />;
}

function CustomerBookings() {
  const { dataVersion, invalidate } = useAppState();
  const [tab, setTab] = useState<Tab>('upcoming');
  const [busyId, setBusyId] = useState<string>();
  const { data, loading, error, reload } = useAsync(() => api.getMyBookings(), [dataVersion]);

  const { upcoming, past } = useMemo(() => {
    const list = data ?? [];
    return {
      upcoming: list.filter((b) => isUpcoming(b)).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      past: list.filter((b) => !isUpcoming(b)).sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    };
  }, [data]);

  async function cancel(b: Booking) {
    const check = canCancel(b, 'customer');
    if (!check.allowed) return notify('Cannot cancel', check.reason);
    const ok = await confirm(
      'Cancel booking?',
      check.late
        ? `This appointment is within ${FREE_CANCELLATION_HOURS} hours. Late cancellations may incur a fee once card payments are enabled.`
        : 'Free cancellation. The barber will be notified.',
      'Cancel booking',
      true,
    );
    if (!ok) return;
    setBusyId(b.id);
    try {
      await api.cancelBooking(b.id, 'customer');
      invalidate();
    } catch (e) {
      notify('Something went wrong', (e as Error).message);
    } finally {
      setBusyId(undefined);
    }
  }

  const actionsFor = (b: Booking): BookingAction[] => {
    if (tab === 'upcoming') {
      return [
        { label: 'View barber', onPress: () => router.push(`/barber/${b.barberId}`) },
        { label: 'Cancel', variant: 'danger', loading: busyId === b.id, onPress: () => cancel(b) },
      ];
    }
    if (b.status === 'completed') {
      return [
        { label: 'Book again', onPress: () => router.push({ pathname: '/book/[barberId]', params: { barberId: b.barberId, serviceId: b.serviceId } }) },
        b.review
          ? { label: `Reviewed · ${b.review.rating}★`, variant: 'ghost', onPress: () => router.push(`/barber/${b.barberId}`) }
          : { label: 'Leave review', variant: 'ghost', onPress: () => router.push({ pathname: '/review/[bookingId]', params: { bookingId: b.id } }) },
      ];
    }
    return [{ label: 'Book again', onPress: () => router.push(`/barber/${b.barberId}`) }];
  };

  const list = tab === 'upcoming' ? upcoming : past;

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.md }}>
        <AppText variant="title">Bookings</AppText>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { key: 'upcoming', label: 'Upcoming', count: upcoming.length },
            { key: 'past', label: 'History' },
          ]}
        />
        {loading && !data ? (
          <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
        ) : error && !data ? (
          <EmptyState icon="cloud-offline-outline" title="Couldn't load bookings" message={error.message} actionLabel="Try again" onAction={reload} />
        ) : list.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title={tab === 'upcoming' ? 'No upcoming appointments' : 'No past bookings yet'}
            message="Find a barber and book your next cut in a few taps."
            actionLabel="Explore barbers"
            onAction={() => router.push('/explore')}
          />
        ) : (
          list.map((b) => (
            <BookingCard key={b.id} booking={b} counterpartName={b.barberName ?? 'Barber'} counterpartAvatar={b.barberAvatarUrl} actions={actionsFor(b)} />
          ))
        )}
        {tab === 'upcoming' && list.length > 0 && (
          <AppText variant="caption" color="textMuted" align="center">
            Free cancellation up to {FREE_CANCELLATION_HOURS} hours before your appointment.
          </AppText>
        )}
      </View>
    </Screen>
  );
}
