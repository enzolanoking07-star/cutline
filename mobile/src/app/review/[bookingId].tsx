import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SignInPrompt } from '@/components/auth';
import { StarInput } from '@/components/review/StarInput';
import { AppText, Avatar, Button, Card, EmptyState, Screen, TextField } from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { REVIEW_COMMENT_MAX, validateReview } from '@/lib/validation';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, spacing } from '@/theme';

export default function ReviewScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const { status } = useSession();
  if (status !== 'signedIn') {
    return <SignInPrompt title="Lämna en recension" message="Logga in för att recensera ditt besök." redirect={`/review/${bookingId}`} />;
  }
  return <ReviewForm bookingId={bookingId} />;
}

function ReviewForm({ bookingId }: { bookingId: string }) {
  const { invalidate } = useAppState();
  const { data: bookings, loading } = useAsync(() => api.getMyBookings(), []);
  const booking = bookings?.find((b) => b.id === bookingId);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState<{ rating?: string; comment?: string }>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (loading && !bookings) {
    return (
      <Screen edges={[]} scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <ActivityIndicator color={colors.text} />
      </Screen>
    );
  }
  if (!booking || booking.status !== 'completed') {
    return (
      <Screen edges={[]} scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <EmptyState icon="star-outline" title="Inget att recensera" message="Du kan bara recensera dina egna genomförda besök." actionLabel="Till bokningarna" onAction={() => router.replace('/bookings')} />
      </Screen>
    );
  }
  if (done || booking.review) {
    return (
      <Screen edges={[]} scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <EmptyState
          icon="checkmark-circle-outline"
          title={done ? 'Tack för din recension' : 'Redan recenserad'}
          message={`Din recension hjälper andra att hitta bra frisörer${booking.barberName ? ` som ${booking.barberName}` : ''}.`}
          actionLabel="Klart"
          onAction={() => (router.canGoBack() ? router.back() : router.replace('/bookings'))}
        />
      </Screen>
    );
  }

  async function submit() {
    const v = validateReview(rating, comment);
    setErrors(v);
    if (v.rating || v.comment) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.submitReview(bookingId, rating, comment.trim());
      invalidate();
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={[]}>
      <View style={{ gap: spacing.xxl, paddingTop: spacing.lg }}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Avatar uri={booking.barberAvatarUrl} name={booking.barberName ?? 'Frisör'} size={44} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">{booking.barberName ?? 'Din frisör'}</AppText>
            <AppText variant="caption" color="textSecondary">
              {booking.serviceName} · {formatDateTime(booking.startsAt)}
            </AppText>
          </View>
        </Card>

        <View style={{ gap: spacing.sm, alignItems: 'center' }}>
          <AppText variant="heading">Hur var ditt besök?</AppText>
          <StarInput value={rating} onChange={(v) => { setRating(v); setErrors((e) => ({ ...e, rating: undefined })); }} />
          {errors.rating && (
            <AppText variant="caption" color="danger">
              {errors.rating}
            </AppText>
          )}
        </View>

        <TextField
          label="Din recension (valfritt)"
          value={comment}
          onChangeText={setComment}
          multiline
          maxLength={REVIEW_COMMENT_MAX}
          placeholder="Vad var bra? Skulle du rekommendera frisören?"
          error={errors.comment}
          hint={`${comment.length}/${REVIEW_COMMENT_MAX} · Visas publikt med ditt förnamn och efternamnets initial.`}
        />

        {error && (
          <AppText color="danger" align="center">
            {error}
          </AppText>
        )}
        <Button title="Publicera recension" onPress={submit} loading={busy} fullWidth size="lg" />
      </View>
    </Screen>
  );
}
