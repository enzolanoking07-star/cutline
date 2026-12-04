import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { BookingCard } from '@/components/booking/BookingCard';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { AppText, Avatar, Card, EmptyState, PressableScale, Screen, SectionHeader, StatCard } from '@/components/ui';
import { useBarberBookingActions } from '@/hooks/useBarberBookingActions';
import { isUpcoming } from '@/lib/bookingRules';
import { canRecordOutcome } from '@/lib/notifications';
import { monthlyEarnings, PLATFORM_COMMISSION_RATE } from '@/lib/earnings';
import { formatPrice } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useBarberId } from '@/hooks/useBarberId';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, spacing } from '@/theme';

export default function BarberDashboard() {
  const barberId = useBarberId();
  const { dataVersion } = useAppState();
  const { data: barber } = useAsync(() => api.getBarber(barberId), [barberId, dataVersion]);
  const { data: bookings, loading, reload } = useAsync(() => api.getBarberBookings(barberId), [barberId, dataVersion]);
  const { actionsFor } = useBarberBookingActions();
  const { context } = useSession();
  const pending = context?.barberStatus === 'pending_review';
  const suspended = context?.barberStatus === 'suspended';

  const stats = useMemo(() => {
    const list = bookings ?? [];
    const upcoming = list.filter((b) => b.status === 'confirmed' && isUpcoming(b)).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const requests = list.filter((b) => b.status === 'pending' && isUpcoming(b)).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const total = list.filter((b) => ['confirmed', 'completed'].includes(b.status)).length;
    const awaitingOutcome = list.filter((b) => canRecordOutcome(b)).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    return { upcoming, requests, total, awaitingOutcome, earnings: monthlyEarnings(list) };
  }, [bookings]);

  const monthName = new Date().toLocaleString('en', { month: 'long' });

  return (
    <Screen refreshing={loading && !!bookings} onRefresh={reload}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <AppText color="textSecondary">Welcome back,</AppText>
          <AppText variant="title">{barber?.displayName.split(' ')[0] ?? ' '}</AppText>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <NotificationBell />
          {barber && <Avatar uri={barber.avatarUrl} name={barber.displayName} size={44} />}
        </View>
      </View>

      {(pending || suspended) && (
        <Card style={styles.banner}>
          <Ionicons name={pending ? 'hourglass-outline' : 'pause-circle-outline'} size={20} color={colors.accent} />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText style={{ fontWeight: '600' }}>{pending ? 'Profile under review' : 'Profile paused'}</AppText>
            <AppText variant="caption" color="textSecondary">
              {pending
                ? 'Customers cannot find you yet. Add your services and opening hours under My profile while we review it.'
                : 'Your profile is hidden from customers. Contact support for details.'}
            </AppText>
          </View>
        </Card>
      )}

      {loading && !bookings ? (
        <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
      ) : (
        <View style={{ gap: spacing.xxxl }}>
          <Animated.View entering={FadeInDown.duration(400)} style={styles.grid}>
            <StatCard icon="calendar-outline" label="Upcoming" value={String(stats.upcoming.length)} hint={stats.requests.length ? `${stats.requests.length} awaiting reply` : undefined} />
            <StatCard icon="checkmark-done-outline" label="Total bookings" value={String(stats.total)} />
            <PressableScale onPress={() => router.push('/my-reviews')} accessibilityLabel="Reviews and replies" style={styles.gridItem}>
              <StatCard icon="star-outline" label="Average rating" value={barber?.ratingCount ? barber.ratingAverage.toFixed(2) : '–'} hint={`${barber?.ratingCount ?? 0} reviews · reply`} />
            </PressableScale>
            <StatCard icon="eye-outline" label="Profile views" value={String(barber?.profileViews ?? 0)} />
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(100).duration(400)}>
            <Card style={{ gap: spacing.md }}>
              <View style={styles.earnHead}>
                <AppText variant="label" color="textSecondary">
                  Earnings · {monthName}
                </AppText>
                <Ionicons name="trending-up" size={18} color={colors.success} />
              </View>
              <AppText variant="display">{formatPrice(stats.earnings.grossMinor)}</AppText>
              <AppText variant="caption" color="textSecondary">
                {stats.earnings.completedCount} completed · {formatPrice(stats.earnings.expectedMinor)} more booked this month
              </AppText>
              <View style={styles.earnSplit}>
                <EarnLine label={`Platform fee (${PLATFORM_COMMISSION_RATE * 100}%)`} value={`– ${formatPrice(stats.earnings.commissionMinor)}`} />
                <EarnLine label="Your payout (estimate)" value={formatPrice(stats.earnings.netMinor)} strong />
              </View>
              <AppText variant="caption" color="textMuted">
                Preview only. Customers pay you directly until card payments and payouts launch.
              </AppText>
            </Card>
          </Animated.View>

          {stats.requests.length > 0 && (
            <View style={{ gap: spacing.md }}>
              <SectionHeader inset={false} title="New requests" subtitle="Reply quickly to rank higher in search" />
              {stats.requests.map((b) => (
                <BookingCard key={b.id} booking={b} counterpartName={b.customerName} actions={actionsFor(b)} />
              ))}
            </View>
          )}

          {stats.awaitingOutcome.length > 0 && (
            <View style={{ gap: spacing.md }}>
              <SectionHeader inset={false} title="How did it go?" subtitle="Mark finished appointments so customers can leave a review" />
              {stats.awaitingOutcome.slice(0, 5).map((b) => (
                <BookingCard key={b.id} booking={b} counterpartName={b.customerName} actions={actionsFor(b)} />
              ))}
            </View>
          )}

          <View style={{ gap: spacing.md }}>
            <SectionHeader inset={false} title="Upcoming appointments" actionLabel="See all" onAction={() => router.push('/schedule')} />
            {stats.upcoming.length === 0 ? (
              <EmptyState icon="calendar-clear-outline" title="Nothing booked yet" message="Keep your availability up to date to get more bookings." />
            ) : (
              stats.upcoming.slice(0, 3).map((b) => <BookingCard key={b.id} booking={b} counterpartName={b.customerName} />)
            )}
          </View>
        </View>
      )}
    </Screen>
  );
}

function EarnLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <AppText variant="caption" color={strong ? 'text' : 'textSecondary'}>
        {label}
      </AppText>
      <AppText variant="caption" color={strong ? 'text' : 'textSecondary'} style={{ fontWeight: '700' }}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start', marginBottom: spacing.xxl, borderColor: colors.accent },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: spacing.md, paddingBottom: spacing.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  gridItem: { flex: 1, minWidth: '45%', flexDirection: 'row' },
  earnHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  earnSplit: { gap: spacing.xs, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
