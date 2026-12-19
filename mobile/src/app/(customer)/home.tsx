import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { BarberCard } from '@/components/barber/BarberCard';
import { BarberRow } from '@/components/barber/BarberRow';
import { AppText, Avatar, Card, EmptyState, PressableScale, Screen, SearchBar, SectionHeader } from '@/components/ui';
import { isUpcoming } from '@/lib/bookingRules';
import { formatPrice, formatTime, relativeDay } from '@/lib/format';
import { bayesianRating } from '@/lib/ranking';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { LocationButton } from '@/components/navigation/LocationButton';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { useUserLocation } from '@/state/Location';
import { useSession } from '@/state/Session';
import { colors, radius, screenPadding, spacing } from '@/theme';
import type { BarberListItem } from '@/types/models';

const AFFORDABLE_MAX_MINOR = 250_00;

function greeting() {
  const h = new Date().getHours();
  return h < 10 ? 'God morgon' : h < 18 ? 'God eftermiddag' : 'God kväll';
}

function Carousel({ data }: { data: BarberListItem[] }) {
  return (
    <FlatList
      horizontal
      data={data}
      keyExtractor={(b) => b.id}
      renderItem={({ item }) => <BarberCard barber={item} />}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: screenPadding, gap: spacing.md }}
      snapToInterval={260 + spacing.md}
      decelerationRate="fast"
    />
  );
}

export default function CustomerHome() {
  const { recentlyViewed, dataVersion } = useAppState();
  const session = useSession();
  const signedIn = session.status === 'signedIn';
  const name = session.context?.fullName;
  const { point } = useUserLocation();
  const { data: result, loading, error, reload } = useAsync(
    () => api.searchBarbers({ sort: 'recommended', near: point, limit: 50 }),
    [point.latitude, point.longitude, dataVersion],
  );
  const barbers = result?.items;
  const { data: bookings } = useAsync(() => (signedIn ? api.getMyBookings() : Promise.resolve([])), [signedIn, dataVersion]);

  const sections = useMemo(() => {
    const list = barbers ?? [];
    return {
      nearby: [...list].sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 6),
      popular: [...list]
        .filter((b) => b.ratingCount >= 20)
        .sort((a, b) => bayesianRating(b.ratingAverage, b.ratingCount) - bayesianRating(a.ratingAverage, a.ratingCount))
        .slice(0, 6),
      affordable: list.filter((b) => b.fromPriceMinor <= AFFORDABLE_MAX_MINOR).sort((a, b) => a.fromPriceMinor - b.fromPriceMinor),
      recent: recentlyViewed.map((id) => list.find((b) => b.id === id)).filter((b): b is BarberListItem => !!b).slice(0, 3),
    };
  }, [barbers, recentlyViewed]);

  const next = bookings?.filter((b) => isUpcoming(b)).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const nextBarber = next && barbers?.find((b) => b.id === next.barberId);

  return (
    <Screen padded={false} refreshing={loading && !!barbers} onRefresh={reload}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <AppText color="textSecondary">{name ? `${greeting()},` : greeting()}</AppText>
          <AppText variant="title">{name ? name.split(' ')[0] : 'Hitta din frisör'}</AppText>
        </View>
        {signedIn ? (
          <View style={styles.headerActions}>
            <NotificationBell />
            <PressableScale onPress={() => router.push('/profile')} accessibilityLabel="Profil">
              <Avatar name={name || session.user?.email || 'Du'} size={44} />
            </PressableScale>
          </View>
        ) : (
          <PressableScale onPress={() => router.push('/sign-in')} accessibilityLabel="Logga in" style={styles.signIn}>
            <AppText variant="caption" style={{ fontWeight: '600' }}>
              Logga in
            </AppText>
          </PressableScale>
        )}
      </View>

      <View style={{ paddingHorizontal: screenPadding, gap: spacing.md }}>
        <SearchBar onPress={() => router.push('/explore')} />
        <LocationButton />
        <PressableScale onPress={() => router.push('/requests')} accessibilityLabel="Lägg en förfrågan">
          <Card style={styles.nextCard}>
            <View style={styles.nextIcon}>
              <Ionicons name="megaphone" size={18} color={colors.textInverse} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">Lägg en förfrågan</AppText>
              <AppText variant="caption" color="textSecondary">
                Visa en bild och din budget. Frisörer svarar med tid och pris.
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Card>
        </PressableScale>
      </View>

      {next && (
        <Animated.View entering={FadeInDown.duration(400)} style={{ paddingHorizontal: screenPadding, marginTop: spacing.xl }}>
          <PressableScale onPress={() => router.push('/bookings')}>
            <Card style={styles.nextCard}>
              <View style={styles.nextIcon}>
                <Ionicons name="calendar" size={18} color={colors.textInverse} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="label" color="textSecondary">
                  Nästa tid
                </AppText>
                <AppText variant="bodyStrong">
                  {relativeDay(next.startsAt)} · {formatTime(next.startsAt)}
                </AppText>
                <AppText variant="caption" color="textSecondary">
                  {next.serviceName} hos {next.barberName ?? nextBarber?.displayName ?? 'din frisör'}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Card>
          </PressableScale>
        </Animated.View>
      )}

      {loading && !barbers ? (
        <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
      ) : error && !barbers ? (
        <EmptyState icon="cloud-offline-outline" title="Kunde inte hämta frisörer" message={error.message} actionLabel="Försök igen" onAction={reload} />
      ) : (
        <View style={{ gap: spacing.xxxl, marginTop: spacing.xxl }}>
          <View>
            <SectionHeader title="I närheten" subtitle="Närmast dig just nu" actionLabel="Visa alla" onAction={() => router.push('/explore')} />
            <Carousel data={sections.nearby} />
          </View>

          <View>
            <SectionHeader title="Prisvärda klippningar" subtitle={`Klippning för ${formatPrice(AFFORDABLE_MAX_MINOR)} eller mindre`} />
            <View style={{ paddingHorizontal: screenPadding, gap: spacing.md }}>
              {sections.affordable.slice(0, 3).map((b) => (
                <BarberRow key={b.id} barber={b} />
              ))}
            </View>
          </View>

          <View>
            <SectionHeader title="Populära" subtitle="Får toppbetyg av verifierade kunder" />
            <Carousel data={sections.popular} />
          </View>

          {sections.recent.length > 0 && (
            <View>
              <SectionHeader title="Senast visade" />
              <View style={{ paddingHorizontal: screenPadding, gap: spacing.md }}>
                {sections.recent.map((b) => (
                  <BarberRow key={b.id} barber={b} />
                ))}
              </View>
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  signIn: { paddingHorizontal: spacing.lg, height: 36, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderStrong, justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  location: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: spacing.xs },
  nextCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  nextIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
});
