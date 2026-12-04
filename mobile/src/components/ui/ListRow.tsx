import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, ColorToken, spacing } from '@/theme';
import { AppText } from './AppText';

interface Props {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  onPress?: () => void;
  tone?: ColorToken;
  last?: boolean;
}

/** Settings-style row. */
export function ListRow({ icon, label, value, onPress, tone = 'text', last }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, !last && styles.border, pressed && { backgroundColor: colors.surfaceRaised }]}
    >
      <Ionicons name={icon} size={20} color={colors[tone]} />
      <AppText color={tone} style={{ flex: 1 }}>
        {label}
      </AppText>
      {value && (
        <AppText variant="caption" color="textMuted">
          {value}
        </AppText>
      )}
      {onPress && <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />}
    </Pressable>
  );
}

export function ListGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.sm }}>
      {title && (
        <AppText variant="label" color="textMuted" style={{ paddingLeft: spacing.xs }}>
          {title}
        </AppText>
      )}
      <View style={styles.group}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 52 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  group: { backgroundColor: colors.surface, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
});
