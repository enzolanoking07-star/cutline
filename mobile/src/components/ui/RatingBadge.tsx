import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '@/theme';
import { AppText } from './AppText';

/**
 * Shows the average with review count. Barbers without reviews get a neutral "Ny"
 * label instead of a 0-star rating so they are not visually penalised.
 */
export function RatingBadge({ average, count, compact }: { average: number; count: number; compact?: boolean }) {
  if (count === 0) {
    return (
      <View style={[styles.newPill]}>
        <AppText variant="caption" color="accent" style={{ fontWeight: '700' }}>
          Ny
        </AppText>
      </View>
    );
  }
  return (
    <View style={styles.row} accessibilityLabel={`Betyg ${average.toFixed(1)} från ${count} recensioner`}>
      <Ionicons name="star" size={compact ? 12 : 14} color={colors.star} />
      <AppText variant="caption" style={{ fontWeight: '700' }}>
        {average.toFixed(1)}
      </AppText>
      <AppText variant="caption" color="textMuted">
        ({count})
      </AppText>
    </View>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View style={styles.row}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons key={i} name={value >= i ? 'star' : value >= i - 0.5 ? 'star-half' : 'star-outline'} size={size} color={colors.star} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs + 1 },
  newPill: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.accent },
});
