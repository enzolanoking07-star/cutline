import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText, PressableScale, RatingBadge, RemoteImage } from '@/components/ui';
import { formatDistance, formatPrice, formatTime, relativeDay } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';
import type { BarberListItem } from '@/types/models';
import { LevelPill } from './LevelPill';

/** Compact list row used in Explore results and "recently viewed". */
export function BarberRow({ barber }: { barber: BarberListItem }) {
  return (
    <PressableScale onPress={() => router.push(`/barber/${barber.id}`)} style={styles.row} pressedScale={0.98}>
      <RemoteImage uri={barber.portfolio[0]?.imageUrl ?? barber.coverUrl} style={styles.thumb} />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {barber.displayName}
          </AppText>
          {barber.isVerified && <Ionicons name="checkmark-circle" size={15} color={colors.info} accessibilityLabel="Verifierad" />}
        </View>
        <LevelPill level={barber.level} compact />
        <AppText variant="caption" color="textSecondary" numberOfLines={1}>
          {barber.specialties.slice(0, 2).join(' · ')}
        </AppText>
        <View style={styles.meta}>
          <RatingBadge average={barber.ratingAverage} count={barber.ratingCount} compact />
          <AppText variant="caption" color="textMuted">
            {barber.area} · {formatDistance(barber.distanceKm)}
          </AppText>
        </View>
        <View style={styles.meta}>
          <AppText variant="caption" style={{ fontWeight: '700' }}>
            från {formatPrice(barber.fromPriceMinor)}
          </AppText>
          {barber.nextAvailable && (
            <AppText variant="caption" color="success">
              · {relativeDay(barber.nextAvailable)} {formatTime(barber.nextAvailable)}
            </AppText>
          )}
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  thumb: { width: 92, height: 104, borderRadius: radius.md },
  body: { flex: 1, gap: 3, justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
});
