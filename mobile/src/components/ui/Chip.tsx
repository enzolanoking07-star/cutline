import { Ionicons } from '@expo/vector-icons';
import { StyleSheet } from 'react-native';
import { colors, radius, spacing } from '@/theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

interface Props {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}

export function Chip({ label, selected, onPress, icon }: Props) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityState={{ selected }}
      style={[styles.chip, selected ? styles.selected : styles.idle]}
    >
      {icon && <Ionicons name={icon} size={14} color={selected ? colors.textInverse : colors.textSecondary} />}
      <AppText variant="caption" color={selected ? 'textInverse' : 'text'} style={{ fontWeight: '600' }}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, height: 34, borderRadius: radius.pill, borderWidth: 1 },
  idle: { backgroundColor: colors.surface, borderColor: colors.border },
  selected: { backgroundColor: colors.text, borderColor: colors.text },
});
