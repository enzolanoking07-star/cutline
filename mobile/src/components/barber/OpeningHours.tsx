import { StyleSheet, View } from 'react-native';
import { AppText, Card } from '@/components/ui';
import { hoursFor, openStatus, WEEK_ORDER, WEEKDAY_NAMES } from '@/lib/openingHours';
import { colors, spacing } from '@/theme';
import type { WorkingHours } from '@/types/models';

/** Weekly opening hours with today highlighted and an "open now" line. */
export function OpeningHours({ hours }: { hours: WorkingHours[] }) {
  const status = openStatus(hours);
  const today = new Date().getDay();
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={styles.status}>
        <View style={[styles.dot, { backgroundColor: status.open ? colors.success : colors.textMuted }]} />
        <AppText color={status.open ? 'success' : 'textSecondary'} style={{ fontWeight: '600' }}>
          {status.text}
        </AppText>
      </View>
      {WEEK_ORDER.map((d) => {
        const isToday = d === today;
        const closed = hoursFor(hours, d) === 'Stängt';
        return (
          <View key={d} style={styles.row}>
            <AppText color={isToday ? 'text' : 'textSecondary'} style={isToday ? styles.bold : undefined}>
              {WEEKDAY_NAMES[d]}
              {isToday ? ' (idag)' : ''}
            </AppText>
            <AppText color={closed ? 'textMuted' : isToday ? 'text' : 'textSecondary'} style={isToday ? styles.bold : undefined}>
              {hoursFor(hours, d)}
            </AppText>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  bold: { fontWeight: '700' },
});
