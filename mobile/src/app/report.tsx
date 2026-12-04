import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SignInPrompt } from '@/components/auth';
import { AppText, Button, Chip, EmptyState, Screen, TextField } from '@/components/ui';
import { REPORT_DETAILS_MAX } from '@/lib/validation';
import { api } from '@/services';
import { useSession } from '@/state/Session';
import { spacing } from '@/theme';
import type { ReportReason, ReportTarget } from '@/types/models';

const REASONS: { key: ReportReason; label: string }[] = [
  { key: 'fake', label: 'Fake or misleading' },
  { key: 'offensive', label: 'Offensive or harassment' },
  { key: 'spam', label: 'Spam or advertising' },
  { key: 'inappropriate_photo', label: 'Inappropriate photo' },
  { key: 'scam', label: 'Scam or fraud' },
  { key: 'other', label: 'Something else' },
];
const TARGETS: ReportTarget[] = ['review', 'barber', 'profile', 'message'];

export default function ReportScreen() {
  const params = useLocalSearchParams<{ targetType: string; targetId: string; subject?: string }>();
  const { status } = useSession();
  const targetType = TARGETS.find((t) => t === params.targetType);
  if (status !== 'signedIn') {
    return <SignInPrompt title="Report content" message="Sign in so our team can follow up on your report." redirect="/home" />;
  }
  if (!targetType || !params.targetId) {
    return (
      <Screen edges={[]} scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <EmptyState icon="flag-outline" title="Nothing to report" actionLabel="Go back" onAction={() => router.back()} />
      </Screen>
    );
  }
  return <ReportForm targetType={targetType} targetId={params.targetId} subject={params.subject} />;
}

function ReportForm({ targetType, targetId, subject }: { targetType: ReportTarget; targetId: string; subject?: string }) {
  const [reason, setReason] = useState<ReportReason>();
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <Screen edges={[]} scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <EmptyState
          icon="checkmark-circle-outline"
          title="Thanks, we got your report"
          message="Our team reviews reports and takes action when something breaks the rules. The person you reported is not told who reported them."
          actionLabel="Done"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  async function submit() {
    if (!reason) return setError('Choose a reason.');
    setBusy(true);
    setError(undefined);
    try {
      await api.reportContent({ targetType, targetId, reason, details: details.trim() || undefined });
      setSent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const what = targetType === 'review' ? 'this review' : targetType === 'barber' ? 'this barber profile' : targetType === 'message' ? 'this message' : 'this person';
  return (
    <Screen edges={[]}>
      <View style={{ gap: spacing.xl, paddingTop: spacing.md }}>
        <View style={{ gap: spacing.xs }}>
          <AppText variant="heading">Why are you reporting {what}?</AppText>
          {subject ? (
            <AppText variant="caption" color="textSecondary">
              {subject}
            </AppText>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {REASONS.map((r) => (
            <Chip key={r.key} label={r.label} selected={reason === r.key} onPress={() => { setReason(r.key); setError(undefined); }} />
          ))}
        </View>
        <TextField
          label="Details (optional)"
          value={details}
          onChangeText={setDetails}
          multiline
          maxLength={REPORT_DETAILS_MAX}
          placeholder="Anything that helps us understand what happened."
          hint={`${details.length}/${REPORT_DETAILS_MAX}`}
        />
        {error && <AppText color="danger">{error}</AppText>}
        <Button title="Send report" onPress={submit} loading={busy} fullWidth size="lg" />
        <AppText variant="caption" color="textMuted">
          In an emergency, contact the police (112). Reports are handled by the Cutline team, usually within 24 hours.
        </AppText>
      </View>
    </Screen>
  );
}
