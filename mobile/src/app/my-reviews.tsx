import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ReviewItem } from '@/components/barber/ReviewItem';
import { ReplyEditor } from '@/components/review/ReplyEditor';
import { AppText, Card, Divider, EmptyState, Screen, Stars } from '@/components/ui';
import { useBarberId } from '@/hooks/useBarberId';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { colors, spacing } from '@/theme';
import type { Review } from '@/types/models';

/** Barber: all reviews of their profile, with public replies. */
export default function MyReviewsScreen() {
  const barberId = useBarberId();
  const { dataVersion } = useAppState();
  const { data: barber } = useAsync(() => api.getBarber(barberId), [barberId, dataVersion]);
  const { data, loading, error, reload } = useAsync(() => api.getReviews(barberId), [barberId, dataVersion]);
  const [updated, setUpdated] = useState<Record<string, Review>>({});
  const reviews = (data ?? []).map((r) => updated[r.id] ?? r);
  const unanswered = reviews.filter((r) => !r.reply).length;

  return (
    <Screen edges={[]} refreshing={loading && !!data} onRefresh={reload}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.md }}>
        {barber && (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
            <AppText variant="display">{barber.ratingCount ? barber.ratingAverage.toFixed(1) : '–'}</AppText>
            <View style={{ gap: 4 }}>
              <Stars value={barber.ratingAverage} />
              <AppText variant="caption" color="textSecondary">
                {barber.ratingCount} verifierade recensioner{unanswered ? ` · ${unanswered} utan svar` : ''}
              </AppText>
            </View>
          </Card>
        )}
        <AppText variant="caption" color="textMuted">
          Svar är publika. Var artig och dela aldrig kunduppgifter. Anmäl en recension om den är falsk eller bryter mot reglerna; du kan inte ta bort recensioner själv.
        </AppText>
        {loading && !data ? (
          <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
        ) : error && !data ? (
          <EmptyState icon="cloud-offline-outline" title="Kunde inte hämta recensionerna" message={error.message} actionLabel="Försök igen" onAction={reload} />
        ) : reviews.length === 0 ? (
          <EmptyState icon="star-outline" title="Inga recensioner än" message="Kunderna kan recensera dig när du har markerat en tid som genomförd." />
        ) : (
          reviews.map((r, i) => (
            <View key={r.id}>
              {i > 0 && <Divider spacing={0} />}
              <ReviewItem
                review={r}
                barberName={barber?.displayName}
                onReport={() => router.push({ pathname: '/report', params: { targetType: 'review', targetId: r.id, subject: `Recension av ${r.customerName}` } })}
                footer={<ReplyEditor review={r} onSaved={(next) => setUpdated((u) => ({ ...u, [r.id]: next }))} />}
              />
            </View>
          ))
        )}
      </View>
    </Screen>
  );
}
