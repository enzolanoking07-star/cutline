import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { EmptyState, Screen } from '@/components/ui';
import { useAppState } from '@/state/AppState';

const REASONS: Record<string, string> = {
  cancelled: 'Verifieringen avbröts.',
  expired: 'Verifieringslänken har gått ut. Börja om.',
  verification_failed: 'Vi kunde inte slutföra verifieringen. Försök igen.',
  invalid_request: 'Något gick fel. Försök igen.',
};

/** Deep link target after BankID: cutline://verify?result=success|error&reason=… */
export default function VerifyResult() {
  const { result, reason } = useLocalSearchParams<{ result?: string; reason?: string }>();
  const { invalidate } = useAppState();
  const ok = result === 'success';
  useEffect(() => {
    if (ok) invalidate();
  }, [ok, invalidate]);
  return (
    <Screen scroll={false} contentStyle={{ justifyContent: 'center' }}>
      <EmptyState
        icon={ok ? 'shield-checkmark-outline' : 'alert-circle-outline'}
        title={ok ? 'Du är verifierad' : 'Inte verifierad'}
        message={ok ? 'Din identitet är bekräftad med BankID. Vi sparar bara att du är verifierad, aldrig ditt personnummer.' : REASONS[reason ?? ''] ?? REASONS.invalid_request}
        actionLabel="Fortsätt"
        onAction={() => router.replace('/')}
      />
    </Screen>
  );
}
