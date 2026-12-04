import { Ionicons } from '@expo/vector-icons';
import { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Avatar, PressableScale, Stars } from '@/components/ui';
import { formatShortDate } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';
import type { Review } from '@/types/models';

interface Props {
  review: Review;
  /** Barber name shown above the reply. */
  barberName?: string;
  /** Shows a "Anmäl" link (signed-in users, not the author). */
  onReport?: () => void;
  /** Extra content below the review, e.g. the barber's reply editor. */
  footer?: ReactNode;
}

export function ReviewItem({ review, barberName, onReport, footer }: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Avatar name={review.customerName} size={34} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">{review.customerName}</AppText>
          <View style={styles.verified}>
            <Ionicons name="shield-checkmark" size={12} color={colors.success} />
            <AppText variant="caption" color="textMuted">
              Verifierad bokning · {formatShortDate(review.createdAt)}
            </AppText>
          </View>
        </View>
        <Stars value={review.rating} size={12} />
      </View>
      {review.comment ? <AppText color="textSecondary">{review.comment}</AppText> : null}
      {review.reply ? (
        <View style={styles.reply}>
          <AppText variant="caption" style={{ fontWeight: '600' }}>
            Reply from {barberName ?? 'frisören'}
          </AppText>
          <AppText variant="caption" color="textSecondary">
            {review.reply}
          </AppText>
        </View>
      ) : null}
      {footer}
      {onReport && (
        <PressableScale onPress={onReport} accessibilityLabel={`Anmäl recension av ${review.customerName}`} style={{ alignSelf: 'flex-start' }}>
          <AppText variant="caption" color="textMuted">
            Anmäl
          </AppText>
        </PressableScale>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, paddingVertical: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  reply: { gap: 2, marginLeft: spacing.lg, paddingLeft: spacing.md, paddingVertical: spacing.xs, borderLeftWidth: 2, borderLeftColor: colors.borderStrong, borderRadius: radius.sm },
});
