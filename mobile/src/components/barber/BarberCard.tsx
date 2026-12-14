import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText, PressableScale, RatingBadge, RemoteImage } from '@/components/ui';
import { formatDistance, formatPrice, formatTime, relativeDay } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';
import { levelBadge } from '@/lib/levels';
import type { BarberListItem } from '@/types/models';
import { LevelPill } from './LevelPill';

/** Large photo-led card used in horizontal carousels on Home. */
export function BarberCard({ barber, width = 260 }: { barber: BarberListItem; width?: number }) {
  return (
    <PressableScale onPress={() => router.push(`/barber/${barber.id}`)} style={[styles.card, { width }]} accessibilityLabel={`Open ${barber.displayName}`}>
      <RemoteImage uri={barber.coverUrl} style={styles.image} />
      <LinearGradient colors={['transparent', 'rgba(10,10,11,0.95)']} style={StyleSheet.absoluteFill} />
      {!barber.isNew && levelBadge(barber.level) && (
        <View style={styles.levelTag}>
          <LevelPill level={barber.level} compact />
        </View>
      )}
      {barber.isNew && (
        <View style={styles.newTag}>
          <AppText variant="label" color="textInverse" style={{ fontSize: 10 }}>
            Ny på Cutline
          </AppText>
        </View>
      )}
      <View style={styles.body}>
        <View style={styles.row}>
          <AppText variant="heading" numberOfLines={1} style={{ flex: 1 }}>
            {barber.displayName}
          </AppText>
          <RatingBadge average={barber.ratingAverage} count={barber.ratingCount} compact />
        </View>
        <AppText variant="caption" color="textSecondary" numberOfLines={1}>
          {barber.area} · {formatDistance(barber.distanceKm)} · från {formatPrice(barber.fromPriceMinor)}
        </AppText>
        {barber.nextAvailable && (
          <View style={[styles.row, { marginTop: spacing.xs, gap: 4 }]}>
            <Ionicons name="time-outline" size={13} color={colors.success} />
            <AppText variant="caption" color="success">
              {relativeDay(barber.nextAvailable)} {formatTime(barber.nextAvailable)}
            </AppText>
          </View>
        )}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { height: 300, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  image: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  body: { position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: spacing.lg, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  levelTag: { position: 'absolute', top: spacing.md, left: spacing.md },
  newTag: { position: 'absolute', top: spacing.md, left: spacing.md, backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 3 },
});
