import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { levelBadge, levelInfo } from '@/lib/levels';
import { colors, radius, spacing } from '@/theme';

/**
 * A barber's level. `compact` shows only the top-level badge ("Populär", "Rekommenderad")
 * and nothing below level 4, for cards and rows; the full pill always shows "Nivå N · name".
 */
export function LevelPill({ level, compact }: { level?: number; compact?: boolean }) {
  const info = levelInfo(level);
  const badge = levelBadge(level);
  if (compact && !badge) return null;
  const top = info.level >= 4;
  const label = compact ? badge! : `Nivå ${info.level} · ${info.name}`;
  return (
    <View style={[styles.pill, top && styles.top]} accessibilityLabel={`Nivå ${info.level} av 5: ${info.name}`}>
      <Ionicons name={top ? 'trophy' : 'ribbon-outline'} size={12} color={top ? colors.textInverse : colors.accent} />
      <AppText variant="caption" color={top ? 'textInverse' : 'accent'} style={{ fontWeight: '700' }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.accent },
  top: { backgroundColor: colors.accent },
});
