import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { AppText, Avatar, Badge, Button, Card } from '@/components/ui';
import { STATUS_LABEL } from '@/lib/bookingRules';
import { canSeeAddress, locationLabel, locationLabelForBarber } from '@/lib/serviceLocations';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { formatDuration, formatPrice, formatTime, relativeDay } from '@/lib/format';
import { ColorToken, colors, spacing } from '@/theme';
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
  /** Who is looking: decides the place wording and whether an exact address may be fetched. */
  viewer?: 'customer' | 'barber';
}

export function BookingCard({ booking, counterpartName, counterpartAvatar, actions, viewer = 'customer' }: Props) {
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
      <PlaceLine booking={booking} viewer={viewer} />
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

/** Where the cut happens, with the exact address once the server allows it. */
function PlaceLine({ booking, viewer }: { booking: Booking; viewer: 'customer' | 'barber' }) {
  const type = booking.locationType ?? 'salon';
  // Only ask the server when there is an address this viewer does not already know.
  const fetchable =
    (viewer === 'customer' && type === 'salon') || (viewer === 'barber' && type === 'customer_home');
  const shouldFetch = fetchable && canSeeAddress(type, booking.status, viewer);
  const { data } = useAsync(
    () => (shouldFetch ? api.getBookingPlace(booking.id).catch(() => null) : Promise.resolve(null)),
    [booking.id, booking.status, shouldFetch],
  );
  const label = viewer === 'barber' ? locationLabelForBarber(type) : locationLabel(type);
  const waiting = viewer === 'customer' && type === 'salon' && booking.status === 'pending';
  const detail = data?.address ?? (waiting ? 'Adressen visas när frisören bekräftat' : type === 'agreed' ? 'Bestäm platsen i chatten' : null);
  return (
    <View style={styles.place} testID="booking-place">
      <Ionicons name={type === 'customer_home' ? 'home-outline' : type === 'agreed' ? 'chatbubbles-outline' : 'location-outline'} size={14} color={colors.textSecondary} />
      <AppText variant="caption" color="textSecondary" style={{ flexShrink: 1 }}>
        {label}
        {detail ? ` · ${detail}` : ''}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  head: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
  when: { width: 82 },
  party: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
