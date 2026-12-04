import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { BookingCard, BookingAction } from '@/components/booking/BookingCard';
import { AppText, EmptyState, Screen, Segmented } from '@/components/ui';
import { SignInPrompt } from '@/components/auth';
import { canCancel, FREE_CANCELLATION_HOURS, isUpcoming } from '@/lib/bookingRules';
import { payWithCard } from '@/lib/cardPayment';
import { cardPaymentsEnabled } from '@/lib/features';
import { formatPrice } from '@/lib/format';
import { cancelRefundNote, paymentState } from '@/lib/payments';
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
  const [payingId, setPayingId] = useState<string>();
  // Paid in this session; the webhook updates the booking shortly after.
  const [justPaid, setJustPaid] = useState<Set<string>>(() => new Set());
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
    const refund = justPaid.has(b.id) ? cancelRefundNote({ ...b, payment: { status: 'succeeded' } }) : cancelRefundNote(b);
    const base = check.late
      ? `This appointment is within ${FREE_CANCELLATION_HOURS} hours. Please cancel earlier next time.`
      : 'Free cancellation. The barber will be notified.';
    const ok = await confirm(
      'Cancel booking?',
      refund ? `${base} ${refund}` : base,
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

  async function pay(b: Booking) {
    setPayingId(b.id);
    try {
      const intent = await api.createBookingPayment(b.id);
      const result = await payWithCard(intent.clientSecret);
      if (result.status === 'paid') {
        setJustPaid((s) => new Set(s).add(b.id));
        notify('Payment received', `${formatPrice(intent.amountMinor)} paid to ${b.barberName ?? 'your barber'}. A receipt is on its way to your email.`);
        invalidate();
      } else if (result.status === 'failed' || result.status === 'unavailable') {
        notify('Payment not completed', result.message);
      }
    } catch (e) {
      notify('Payment not available', (e as Error).message);
    } finally {
      setPayingId(undefined);
    }
  }

  const paymentAction = (b: Booking): BookingAction | null => {
    const state = justPaid.has(b.id) && !b.payment ? 'paid' : paymentState(b, cardPaymentsEnabled);
    switch (state) {
      case 'pay':
        return { label: `Pay ${formatPrice(b.priceMinor)}`, loading: payingId === b.id, onPress: () => pay(b) };
      case 'processing':
        return { label: 'Payment processing', variant: 'ghost', onPress: () => invalidate() };
      case 'paid':
        return { label: 'Paid by card ✓', variant: 'ghost', onPress: () => notify('Paid', 'This appointment is paid. Nothing to pay at the shop.') };
      case 'refunded':
        return { label: 'Refunded', variant: 'ghost', onPress: () => notify('Refunded', 'The card payment for this booking was refunded.') };
      default:
        return null;
    }
  };

  const actionsFor = (b: Booking): BookingAction[] => {
    const payment = paymentAction(b);
    if (tab === 'upcoming') {
      return [
        ...(payment ? [payment] : []),
        { label: 'View barber', onPress: () => router.push(`/barber/${b.barberId}`) },
        { label: 'Cancel', variant: 'danger', loading: busyId === b.id, onPress: () => cancel(b) },
      ];
    }
    if (payment && payment.label === 'Refunded') {
      return [payment, { label: 'Book again', onPress: () => router.push(`/barber/${b.barberId}`) }];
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
