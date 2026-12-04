import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '@/theme';
import { AppText } from './AppText';

interface Props<T extends string> {
  options: { key: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
}

export function Segmented<T extends string>({ options, value, onChange }: Props<T>) {
  return (
    <View style={styles.wrap} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} style={[styles.item, active && styles.active]} accessibilityRole="tab" accessibilityState={{ selected: active }}>
            <AppText variant="caption" color={active ? 'textInverse' : 'textSecondary'} style={{ fontWeight: '600' }}>
              {o.label}
              {o.count ? ` · ${o.count}` : ''}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.pill, padding: spacing.xs, borderWidth: 1, borderColor: colors.border },
  item: { flex: 1, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  active: { backgroundColor: colors.text },
});
