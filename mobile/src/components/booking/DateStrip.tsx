import { ScrollView, StyleSheet } from 'react-native';
import { AppText, PressableScale } from '@/components/ui';
import { formatShortDate, formatWeekday } from '@/lib/format';
import { colors, radius, screenPadding, spacing } from '@/theme';

interface Props {
  days: Date[];
  selected: Date;
  onSelect: (d: Date) => void;
  isClosed?: (d: Date) => boolean;
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export function DateStrip({ days, selected, onSelect, isClosed }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {days.map((d) => {
        const active = sameDay(d, selected);
        const closed = isClosed?.(d);
        return (
          <PressableScale
            key={d.toISOString()}
            onPress={() => onSelect(d)}
            accessibilityLabel={formatShortDate(d)}
            accessibilityState={{ selected: active }}
            style={[styles.day, active && styles.active, closed && !active && { opacity: 0.4 }]}
          >
            <AppText variant="label" color={active ? 'textInverse' : 'textSecondary'} style={{ fontSize: 11 }}>
              {formatWeekday(d)}
            </AppText>
            <AppText variant="heading" color={active ? 'textInverse' : 'text'}>
              {d.getDate()}
            </AppText>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm, paddingHorizontal: screenPadding },
  day: { width: 56, height: 72, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  active: { backgroundColor: colors.text, borderColor: colors.text },
});
