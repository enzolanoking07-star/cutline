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
    return <SignInPrompt title="Dina bokningar" message="Logga in för att se och hantera dina tider." redirect="/bookings" />;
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
    if (!check.allowed) return notify('Kan inte avboka', check.reason);
    const refund = justPaid.has(b.id) ? cancelRefundNote({ ...b, payment: { status: 'succeeded' } }) : cancelRefundNote(b);
    const base = check.late
      ? `Tiden är inom ${FREE_CANCELLATION_HOURS} timmar. Försök avboka tidigare nästa gång.`
      : 'Kostnadsfri avbokning. Frisören meddelas.';
    const ok = await confirm(
      'Avboka tiden?',
      refund ? `${base} ${refund}` : base,
      'Avboka',
      true,
    );
    if (!ok) return;
    setBusyId(b.id);
    try {
      await api.cancelBooking(b.id, 'customer');
      invalidate();
    } catch (e) {
      notify('Något gick fel', (e as Error).message);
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
        notify('Betalningen är klar', `${formatPrice(intent.amountMinor)} betalt till ${b.barberName ?? 'din frisör'}. Ett kvitto skickas till din e-post.`);
        invalidate();
      } else if (result.status === 'failed' || result.status === 'unavailable') {
        notify('Betalningen genomfördes inte', result.message);
      }
    } catch (e) {
      notify('Betalning är inte tillgänglig', (e as Error).message);
    } finally {
      setPayingId(undefined);
    }
  }

  const paymentAction = (b: Booking): BookingAction | null => {
    const state = justPaid.has(b.id) && !b.payment ? 'paid' : paymentState(b, cardPaymentsEnabled);
    switch (state) {
      case 'pay':
        return { label: `Betala ${formatPrice(b.priceMinor)}`, loading: payingId === b.id, onPress: () => pay(b) };
      case 'processing':
        return { label: 'Betalningen behandlas', variant: 'ghost', onPress: () => invalidate() };
      case 'paid':
        return { label: 'Betald med kort ✓', variant: 'ghost', onPress: () => notify('Betald', 'Tiden är betald. Du behöver inte betala på plats.') };
      case 'refunded':
        return { label: 'Återbetald', variant: 'ghost', onPress: () => notify('Återbetald', 'Kortbetalningen för bokningen har återbetalats.') };
      default:
        return null;
    }
  };

  const actionsFor = (b: Booking): BookingAction[] => {
    const payment = paymentAction(b);
    if (tab === 'upcoming') {
      return [
        ...(payment ? [payment] : []),
        { label: 'Visa frisör', onPress: () => router.push(`/barber/${b.barberId}`) },
        { label: 'Avbryt', variant: 'danger', loading: busyId === b.id, onPress: () => cancel(b) },
      ];
    }
    if (payment && payment.label === 'Återbetald') {
      return [payment, { label: 'Boka igen', onPress: () => router.push(`/barber/${b.barberId}`) }];
    }
    if (b.status === 'completed') {
      return [
        { label: 'Boka igen', onPress: () => router.push({ pathname: '/book/[barberId]', params: { barberId: b.barberId, serviceId: b.serviceId } }) },
        b.review
          ? { label: `Recenserad · ${b.review.rating}★`, variant: 'ghost', onPress: () => router.push(`/barber/${b.barberId}`) }
          : { label: 'Lämna recension', variant: 'ghost', onPress: () => router.push({ pathname: '/review/[bookingId]', params: { bookingId: b.id } }) },
      ];
    }
    return [{ label: 'Boka igen', onPress: () => router.push(`/barber/${b.barberId}`) }];
  };

  const list = tab === 'upcoming' ? upcoming : past;

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.md }}>
        <AppText variant="title">Bokningar</AppText>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { key: 'upcoming', label: 'Kommande', count: upcoming.length },
            { key: 'past', label: 'Historik' },
          ]}
        />
        {loading && !data ? (
          <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
        ) : error && !data ? (
          <EmptyState icon="cloud-offline-outline" title="Kunde inte hämta bokningarna" message={error.message} actionLabel="Försök igen" onAction={reload} />
        ) : list.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title={tab === 'upcoming' ? 'Inga kommande tider' : 'Inga tidigare bokningar än'}
            message="Hitta en frisör och boka nästa klippning med några tryck."
            actionLabel="Utforska frisörer"
            onAction={() => router.push('/explore')}
          />
        ) : (
          list.map((b) => (
            <BookingCard key={b.id} booking={b} counterpartName={b.barberName ?? 'Frisör'} counterpartAvatar={b.barberAvatarUrl} actions={actionsFor(b)} />
          ))
        )}
        {tab === 'upcoming' && list.length > 0 && (
          <AppText variant="caption" color="textMuted" align="center">
            Kostnadsfri avbokning upp till {FREE_CANCELLATION_HOURS} timmar före din tid.
          </AppText>
        )}
      </View>
    </Screen>
  );
}
