import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LevelCard } from '@/components/barber/LevelCard';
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

  const monthName = new Date().toLocaleString('sv-SE', { month: 'long' });

  return (
    <Screen refreshing={loading && !!bookings} onRefresh={reload}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <AppText color="textSecondary">Välkommen tillbaka,</AppText>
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
            <AppText style={{ fontWeight: '600' }}>{pending ? 'Profilen granskas' : 'Profilen är pausad'}</AppText>
            <AppText variant="caption" color="textSecondary">
              {pending
                ? 'Kunder kan inte hitta dig än. Lägg till tjänster och öppettider under Min profil medan vi granskar den.'
                : 'Din profil är dold för kunder. Kontakta supporten för mer information.'}
            </AppText>
          </View>
        </Card>
      )}

      {loading && !bookings ? (
        <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
      ) : (
        <View style={{ gap: spacing.xxxl }}>
          <Animated.View entering={FadeInDown.duration(400)} style={styles.grid}>
            <StatCard icon="calendar-outline" label="Kommande" value={String(stats.upcoming.length)} hint={stats.requests.length ? `${stats.requests.length} väntar på svar` : undefined} />
            <StatCard icon="checkmark-done-outline" label="Bokningar totalt" value={String(stats.total)} />
            <PressableScale onPress={() => router.push('/my-reviews')} accessibilityLabel="Recensioner och svar" style={styles.gridItem}>
              <StatCard icon="star-outline" label="Snittbetyg" value={barber?.ratingCount ? barber.ratingAverage.toFixed(2) : '–'} hint={`${barber?.ratingCount ?? 0} recensioner · svara`} />
            </PressableScale>
            <StatCard icon="eye-outline" label="Profilvisningar" value={String(barber?.profileViews ?? 0)} />
          </Animated.View>

          {!pending && (
            <Animated.View entering={FadeInDown.delay(50).duration(400)}>
              <LevelCard refreshKey={dataVersion} />
            </Animated.View>
          )}

          <Animated.View entering={FadeInDown.delay(100).duration(400)}>
            <Card style={{ gap: spacing.md }}>
              <View style={styles.earnHead}>
                <AppText variant="label" color="textSecondary">
                  Intäkter · {monthName}
                </AppText>
                <Ionicons name="trending-up" size={18} color={colors.success} />
              </View>
              <AppText variant="display">{formatPrice(stats.earnings.grossMinor)}</AppText>
              <AppText variant="caption" color="textSecondary">
                {stats.earnings.completedCount} genomförda · {formatPrice(stats.earnings.expectedMinor)} till bokat denna månad
              </AppText>
              <View style={styles.earnSplit}>
                <EarnLine label={`Plattformsavgift (${PLATFORM_COMMISSION_RATE * 100} %)`} value={`– ${formatPrice(stats.earnings.commissionMinor)}`} />
                <EarnLine label="Din utbetalning (uppskattning)" value={formatPrice(stats.earnings.netMinor)} strong />
              </View>
              <AppText variant="caption" color="textMuted">
                Endast förhandsvisning. Kunderna betalar dig direkt tills kortbetalningar och utbetalningar lanseras.
              </AppText>
            </Card>
          </Animated.View>

          {stats.requests.length > 0 && (
            <View style={{ gap: spacing.md }}>
              <SectionHeader inset={false} title="Nya förfrågningar" subtitle="Svara snabbt för att synas högre i sökningen" />
              {stats.requests.map((b) => (
                <BookingCard key={b.id} booking={b} counterpartName={b.customerName} viewer="barber" actions={actionsFor(b)} />
              ))}
            </View>
          )}

          {stats.awaitingOutcome.length > 0 && (
            <View style={{ gap: spacing.md }}>
              <SectionHeader inset={false} title="Hur gick det?" subtitle="Markera avslutade tider så att kunderna kan lämna en recension" />
              {stats.awaitingOutcome.slice(0, 5).map((b) => (
                <BookingCard key={b.id} booking={b} counterpartName={b.customerName} viewer="barber" actions={actionsFor(b)} />
              ))}
            </View>
          )}

          <View style={{ gap: spacing.md }}>
            <SectionHeader inset={false} title="Kommande tider" actionLabel="Visa alla" onAction={() => router.push('/schedule')} />
            {stats.upcoming.length === 0 ? (
              <EmptyState icon="calendar-clear-outline" title="Inga bokningar än" message="Håll dina tider uppdaterade för att få fler bokningar." />
            ) : (
              stats.upcoming.slice(0, 3).map((b) => <BookingCard key={b.id} booking={b} counterpartName={b.customerName} viewer="barber" />)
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
