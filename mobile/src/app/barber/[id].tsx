import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { clienteleOf, clienteleText } from '@/lib/clientele';
import { SERVICE_LOCATIONS, serviceLocationsOf } from '@/lib/serviceLocations';
import { router, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PortfolioGrid } from '@/components/barber/PortfolioGrid';
import { ReviewItem } from '@/components/barber/ReviewItem';
import { ServiceRow } from '@/components/barber/ServiceRow';
import { AppText, Avatar, Button, Card, Chip, Divider, EmptyState, IconButton, PressableScale, RatingBadge, RemoteImage } from '@/components/ui';
import { distanceKm } from '@/lib/geo';
import { formatDistance, formatPrice, formatTime, relativeDay } from '@/lib/format';
import { notify } from '@/lib/confirm';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import type { Barber, TimeSlot } from '@/types/models';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { useUserLocation } from '@/state/Location';
import { colors, radius, screenPadding, spacing } from '@/theme';
import { LevelPill } from '@/components/barber/LevelPill';
import { OpeningHours } from '@/components/barber/OpeningHours';
import { levelInfo } from '@/lib/levels';

const HERO = 300;
const SEARCH_DAYS = 14;

/** Today's first free times and the next free time within two weeks, as the server reports them. */
async function findFreeTimes(barber: Barber): Promise<{ today: TimeSlot[]; next?: string }> {
  const active = barber.services.filter((s) => s.isActive);
  if (active.length === 0) return { today: [] };
  const shortest = active.reduce((a, b) => (b.durationMinutes < a.durationMinutes ? b : a));
  const day = new Date();
  for (let i = 0; i < SEARCH_DAYS; i++) {
    const slots = (await api.getSlots(barber.id, shortest.id, day)).filter((s) => s.available);
    if (slots.length > 0) return { today: i === 0 ? slots.slice(0, 4) : [], next: slots[0].startsAt };
    day.setDate(day.getDate() + 1);
  }
  return { today: [] };
}

export default function BarberProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { markViewed, dataVersion } = useAppState();
  const { point } = useUserLocation();
  const session = useSession();
  const signedIn = session.status === 'signedIn';
  const { data: barber, loading } = useAsync(() => api.getBarber(id), [id]);
  const { data: reviews } = useAsync(() => api.getReviews(id), [id]);
  // Free times come from the server (it alone sees every booking), for the shortest service.
  const { data: free } = useAsync(() => (barber ? findFreeTimes(barber) : Promise.resolve(undefined)), [barber?.id, dataVersion]);

  useEffect(() => {
    if (barber) markViewed(barber.id);
  }, [barber, markViewed]);

  if (loading || !barber) {
    return (
      <SafeAreaView style={[styles.root, { justifyContent: 'center' }]}>
        {loading ? (
          <ActivityIndicator color={colors.text} />
        ) : (
          <EmptyState icon="person-outline" title="Frisören hittades inte" actionLabel="Gå tillbaka" onAction={() => router.back()} />
        )}
      </SafeAreaView>
    );
  }

  const services = barber.services.filter((s) => s.isActive);
  const fromPrice = Math.min(...services.map((s) => s.priceMinor));
  const todaysSlots = free?.today ?? [];
  const nextAvailable = free?.next;
  const book = (serviceId?: string) => router.push({ pathname: '/book/[barberId]', params: { barberId: barber.id, ...(serviceId ? { serviceId } : {}) } });

  const pageTitle = `${barber.displayName} – frisör i ${barber.area} | Cutline`;
  const pageDescription = `Se priser, lediga tider och recensioner för ${barber.displayName} i ${barber.area}, ${barber.city}. Boka direkt på Cutline.`;

  return (
    <View style={styles.root}>
      <Head>
        <title>{pageTitle}</title>
        <meta name="description" content={pageDescription} />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={pageDescription} />
      </Head>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }}>
        <View style={{ height: HERO }}>
          <RemoteImage uri={barber.coverUrl} style={StyleSheet.absoluteFill} fallbackIcon={null} />
          <LinearGradient colors={['rgba(10,10,11,0.5)', 'transparent', colors.background]} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
        </View>

        <View style={styles.body}>
          <Animated.View entering={FadeInDown.duration(400)} style={styles.identity}>
            <Avatar uri={barber.avatarUrl} name={barber.displayName} size={76} ring />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.row}>
                <AppText variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {barber.displayName}
                </AppText>
                {barber.isVerified && <Ionicons name="checkmark-circle" size={20} color={colors.info} accessibilityLabel="Verifierad frisör" />}
                {barber.identityVerified && <Ionicons name="shield-checkmark" size={18} color={colors.success} accessibilityLabel="Identitet verifierad med BankID" />}
              </View>
              <View style={styles.row}>
                <Ionicons name="location-outline" size={14} color={colors.textSecondary} />
                <AppText variant="caption" color="textSecondary">
                  {[barber.area, barber.city].filter(Boolean).join(', ')} · ca {formatDistance(distanceKm(point, barber.location))}
                </AppText>
              </View>
              <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                <RatingBadge average={barber.ratingAverage} count={barber.ratingCount} />
                <LevelPill level={barber.level} compact />
              </View>
            </View>
          </Animated.View>

          <View style={styles.stats}>
            <Stat value={`${barber.yearsExperience} år`} label="Erfarenhet" />
            <Stat value={`Nivå ${levelInfo(barber.level).level}`} label={levelInfo(barber.level).name} />
            <Stat value={formatPrice(fromPrice)} label="Från" />
          </View>

          {barber.portfolio.length > 0 && (
            <Section title="Bilder på mitt arbete">
              <PortfolioGrid items={barber.portfolio} />
            </Section>
          )}

          <Section title="Om">
            <View style={styles.clientele}>
              <Ionicons name="people-outline" size={16} color={colors.textSecondary} />
              <AppText variant="label">{clienteleText(clienteleOf(barber))}</AppText>
            </View>
            <View style={styles.places} testID="profile-places">
              {SERVICE_LOCATIONS.filter((l) => serviceLocationsOf(barber).includes(l.key)).map((l) => (
                <Chip key={l.key} label={l.label} />
              ))}
            </View>
            {serviceLocationsOf(barber).includes('salon') && (
              <AppText variant="caption" color="textMuted">
                Exakt adress visas när bokningen är bekräftad.
              </AppText>
            )}
            <AppText color="textSecondary">{barber.bio}</AppText>
            <View style={styles.chips}>
              {barber.specialties.map((s) => (
                <Chip key={s} label={s} />
              ))}
            </View>
          </Section>

          <Section title="Tjänster och priser">
            <View style={{ gap: spacing.sm }}>
              {services.map((s) => (
                <ServiceRow key={s.id} service={s} trailing="book" onPress={() => book(s.id)} />
              ))}
            </View>
          </Section>

          <Section title="Lediga tider">
            <Card style={{ gap: spacing.md }}>
              {todaysSlots.length > 0 ? (
                <>
                  <AppText variant="caption" color="textSecondary">
                    Ledig idag
                  </AppText>
                  <View style={styles.chips}>
                    {todaysSlots.map((s) => (
                      <Chip key={s.startsAt} label={formatTime(s.startsAt)} onPress={() => book()} />
                    ))}
                  </View>
                </>
              ) : (
                <AppText color="textSecondary">
                  {!free
                    ? 'Letar efter lediga tider…'
                    : nextAvailable
                      ? `Nästa lediga tid: ${relativeDay(nextAvailable)} kl. ${formatTime(nextAvailable)}`
                      : 'Inga lediga tider de närmaste två veckorna.'}
                </AppText>
              )}
            </Card>
          </Section>

          <Section title="Öppettider">
            <OpeningHours hours={barber.workingHours} />
          </Section>

          <Section title={`Recensioner${barber.ratingCount ? ` · ${barber.ratingCount}` : ''}`}>
            {reviews && reviews.length > 0 ? (
              reviews.map((r, i) => (
                <View key={r.id}>
                  {i > 0 && <Divider spacing={0} />}
                  <ReviewItem
                    review={r}
                    barberName={barber.displayName}
                    onReport={
                      signedIn && r.customerId !== session.user?.id && session.barberId !== barber.id
                        ? () => router.push({ pathname: '/report', params: { targetType: 'review', targetId: r.id, subject: `Recension av ${r.customerName}` } })
                        : undefined
                    }
                  />
                </View>
              ))
            ) : (
              <AppText color="textSecondary">Inga recensioner än. {barber.displayName.split(' ')[0]} är ny på Cutline, och recensioner kommer bara från genomförda bokningar.</AppText>
            )}
          </Section>

          {signedIn && session.barberId !== barber.id && (
            <PressableScale
              onPress={() => router.push({ pathname: '/report', params: { targetType: 'barber', targetId: barber.id, subject: barber.displayName } })}
              accessibilityLabel="Anmäl profilen"
              style={styles.reportLink}
            >
              <Ionicons name="flag-outline" size={14} color={colors.textMuted} />
              <AppText variant="caption" color="textMuted">
                Anmäl profilen
              </AppText>
            </PressableScale>
          )}
        </View>
      </ScrollView>

      <View style={[styles.topBar, { top: insets.top + spacing.sm }]}>
        <IconButton name="chevron-back" label="Tillbaka" translucent onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
        <IconButton name="share-outline" label="Dela" translucent onPress={() => shareBarber(barber.displayName)} />
      </View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" color="textSecondary">
            Från
          </AppText>
          <AppText variant="heading">{formatPrice(fromPrice)}</AppText>
        </View>
        {session.role !== 'barber' && session.role !== 'admin' && (
          <IconButton
            name="chatbubble-ellipses-outline"
            label="Chatta med frisören"
            size={48}
            onPress={() => router.push({ pathname: '/chat/request/[barberId]', params: { barberId: barber.id } })}
          />
        )}
        <Button title="Boka tid" onPress={() => book()} style={{ flex: 1.6 }} />
      </View>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <AppText variant="heading">{value}</AppText>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.xxxl }}>
      <AppText variant="heading">{title}</AppText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clientele: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  places: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  root: { flex: 1, backgroundColor: colors.background },
  body: { paddingHorizontal: screenPadding, marginTop: -56 },
  identity: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stats: { flexDirection: 'row', marginTop: spacing.xxl, paddingVertical: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  reportLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'center', marginTop: spacing.xxxl, padding: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  topBar: { position: 'absolute', left: screenPadding, right: screenPadding, flexDirection: 'row', justifyContent: 'space-between' },
  footer: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.lg,
    paddingHorizontal: screenPadding, paddingTop: spacing.md, backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
});

/** Native share sheet in the apps; on the website the profile's own address, with a fallback for browsers without sharing. */
function shareBarber(name: string) {
  const message = `${name} på Cutline`;
  if (Platform.OS !== 'web') return Share.share({ message }).catch(() => undefined);
  const url = window.location.href;
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    return navigator.share({ title: message, url }).catch(() => undefined);
  }
  return notify('Dela', `Kopiera länken: ${url}`);
}
