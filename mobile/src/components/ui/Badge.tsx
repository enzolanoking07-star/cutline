import { StyleSheet, View } from 'react-native';
import { colors, ColorToken, radius, spacing } from '@/theme';
import { AppText } from './AppText';

export function Badge({ label, tone = 'textSecondary' }: { label: string; tone?: ColorToken }) {
  return (
    <View style={[styles.badge, { borderColor: colors[tone] }]}>
      <View style={[styles.dot, { backgroundColor: colors[tone] }]} />
      <AppText variant="caption" color={tone} style={{ fontWeight: '600' }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
