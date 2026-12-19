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
  { key: 'fake', label: 'Falskt eller vilseledande' },
  { key: 'offensive', label: 'Kränkande eller trakasserier' },
  { key: 'spam', label: 'Spam eller reklam' },
  { key: 'inappropriate_photo', label: 'Olämplig bild' },
  { key: 'scam', label: 'Bedrägeri' },
  { key: 'other', label: 'Något annat' },
];
const TARGETS: ReportTarget[] = ['review', 'barber', 'profile', 'message', 'cut_request'];

export default function ReportScreen() {
  const params = useLocalSearchParams<{ targetType: string; targetId: string; subject?: string }>();
  const { status } = useSession();
  const targetType = TARGETS.find((t) => t === params.targetType);
  if (status !== 'signedIn') {
    return <SignInPrompt title="Anmäl innehåll" message="Logga in så att vi kan följa upp din anmälan." redirect="/home" />;
  }
  if (!targetType || !params.targetId) {
    return (
      <Screen edges={[]} scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <EmptyState icon="flag-outline" title="Inget att anmäla" actionLabel="Gå tillbaka" onAction={() => router.back()} />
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
          title="Tack, vi har tagit emot din anmälan"
          message="Vårt team granskar anmälningar och agerar när något bryter mot reglerna. Den du anmält får inte veta vem som anmälde."
          actionLabel="Klart"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  async function submit() {
    if (!reason) return setError('Välj en anledning.');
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

  const what = targetType === 'review' ? 'den här recensionen' : targetType === 'barber' ? 'den här frisörprofilen' : targetType === 'message' ? 'det här meddelandet' : 'den här personen';
  return (
    <Screen edges={[]}>
      <View style={{ gap: spacing.xl, paddingTop: spacing.md }}>
        <View style={{ gap: spacing.xs }}>
          <AppText variant="heading">Varför anmäler du {what}?</AppText>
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
          label="Detaljer (valfritt)"
          value={details}
          onChangeText={setDetails}
          multiline
          maxLength={REPORT_DETAILS_MAX}
          placeholder="Allt som hjälper oss att förstå vad som hänt."
          hint={`${details.length}/${REPORT_DETAILS_MAX}`}
        />
        {error && <AppText color="danger">{error}</AppText>}
        <Button title="Skicka anmälan" onPress={submit} loading={busy} fullWidth size="lg" />
        <AppText variant="caption" color="textMuted">
          Vid nödsituation, ring 112. Anmälningar hanteras av Cutline-teamet, oftast inom 24 timmar.
        </AppText>
      </View>
    </Screen>
  );
}
