import { StyleSheet, View } from 'react-native';
import { AppText, Avatar, Badge, Button, Card } from '@/components/ui';
import { STATUS_LABEL } from '@/lib/bookingRules';
import { formatDuration, formatPrice, formatTime, relativeDay } from '@/lib/format';
import { ColorToken, spacing } from '@/theme';
import type { Booking, BookingStatus } from '@/types/models';

const TONE: Record<BookingStatus, ColorToken> = {
  pending: 'warning',
  confirmed: 'success',
  rejected: 'textMuted',
  cancelled_by_customer: 'textMuted',
  cancelled_by_barber: 'danger',
  completed: 'textSecondary',
  no_show: 'danger',
};

export interface BookingAction {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
}

interface Props {
  booking: Booking;
  /** Name + avatar of the other party (barber for customers, customer for barbers). */
  counterpartName: string;
  counterpartAvatar?: string;
  actions?: BookingAction[];
  onPress?: () => void;
}

export function BookingCard({ booking, counterpartName, counterpartAvatar, actions }: Props) {
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={styles.head}>
        <View style={styles.when}>
          <AppText variant="label" color="textSecondary">
            {relativeDay(booking.startsAt)}
          </AppText>
          <AppText variant="title">{formatTime(booking.startsAt)}</AppText>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {booking.serviceName}
          </AppText>
          <View style={styles.party}>
            <Avatar uri={counterpartAvatar} name={counterpartName} size={20} />
            <AppText variant="caption" color="textSecondary" numberOfLines={1}>
              {counterpartName}
            </AppText>
          </View>
          <AppText variant="caption" color="textMuted">
            {formatDuration(booking.durationMinutes)} · {formatPrice(booking.priceMinor)}
            {booking.payment?.status === 'succeeded' ? ' · Betald med kort' : booking.payment?.status === 'refunded' ? ' · Återbetald' : ''}
          </AppText>
        </View>
      </View>
      <Badge label={STATUS_LABEL[booking.status]} tone={TONE[booking.status]} />
      {!!actions?.length && (
        <View style={styles.actions}>
          {actions.map((a) => (
            <Button key={a.label} title={a.label} onPress={a.onPress} variant={a.variant ?? 'secondary'} size="sm" loading={a.loading} style={{ flex: 1 }} />
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
  when: { width: 82 },
  party: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
