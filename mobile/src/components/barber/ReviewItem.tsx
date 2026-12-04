import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { AppText, Avatar, Stars } from '@/components/ui';
import { formatShortDate } from '@/lib/format';
import { colors, spacing } from '@/theme';
import type { Review } from '@/types/models';

export function ReviewItem({ review }: { review: Review }) {
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Avatar name={review.customerName} size={34} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">{review.customerName}</AppText>
          <View style={styles.verified}>
            <Ionicons name="shield-checkmark" size={12} color={colors.success} />
            <AppText variant="caption" color="textMuted">
              Verified booking · {formatShortDate(review.createdAt)}
            </AppText>
          </View>
        </View>
        <Stars value={review.rating} size={12} />
      </View>
      <AppText color="textSecondary">{review.comment}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, paddingVertical: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
