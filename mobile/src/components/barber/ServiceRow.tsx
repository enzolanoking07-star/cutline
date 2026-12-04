import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { AppText, PressableScale } from '@/components/ui';
import { formatDuration, formatPrice } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';
import type { BarberService } from '@/types/models';

interface Props {
  service: BarberService;
  selected?: boolean;
  onPress?: () => void;
  trailing?: 'select' | 'book' | 'none';
}

export function ServiceRow({ service, selected, onPress, trailing = 'select' }: Props) {
  return (
    <PressableScale onPress={onPress} disabled={!onPress} dimWhenDisabled={false} pressedScale={0.98} accessibilityState={{ selected }} style={[styles.row, selected && styles.selected]}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong">{service.name}</AppText>
        <AppText variant="caption" color="textSecondary">
          {formatDuration(service.durationMinutes)}
          {service.description ? ` · ${service.description}` : ''}
        </AppText>
      </View>
      <AppText variant="bodyStrong">{formatPrice(service.priceMinor)}</AppText>
      {trailing === 'select' && (
        <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={20} color={selected ? colors.text : colors.textMuted} />
      )}
      {trailing === 'book' && <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  selected: { borderColor: colors.text, backgroundColor: colors.surfaceRaised },
});
