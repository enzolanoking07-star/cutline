import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { AppText } from '@/components/ui';
import { useUserLocation } from '@/state/Location';
import { colors, spacing } from '@/theme';

/** "Near Södermalm ▾": opens the location picker. */
export function LocationButton() {
  const { label, source, locating } = useUserLocation();
  return (
    <Pressable onPress={() => router.push('/location')} style={styles.row} accessibilityRole="button" accessibilityLabel={`Searching near ${label}. Change location`}>
      <Ionicons name={source === 'device' ? 'navigate' : 'location-outline'} size={14} color={colors.textSecondary} />
      <AppText variant="caption" color="textSecondary">
        {locating ? 'Finding your location…' : `Near ${label}`}
      </AppText>
      <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', paddingVertical: 4 } });
