import { Pressable, StyleSheet, View } from 'react-native';
import { screenPadding, spacing } from '@/theme';
import { AppText } from './AppText';

interface Props {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  inset?: boolean;
}

export function SectionHeader({ title, subtitle, actionLabel, onAction, inset = true }: Props) {
  return (
    <View style={[styles.row, inset && { paddingHorizontal: screenPadding }]}>
      <View style={{ flex: 1 }}>
        <AppText variant="heading">{title}</AppText>
        {subtitle && (
          <AppText variant="caption" color="textSecondary">
            {subtitle}
          </AppText>
        )}
      </View>
      {actionLabel && (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button">
          <AppText variant="caption" color="textSecondary" style={{ fontWeight: '600' }}>
            {actionLabel}
          </AppText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: spacing.md },
});
