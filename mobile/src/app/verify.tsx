import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { EmptyState, Screen } from '@/components/ui';
import { useAppState } from '@/state/AppState';

const REASONS: Record<string, string> = {
  cancelled: 'Verification was cancelled.',
  expired: 'The verification link expired. Please start again.',
  verification_failed: 'We could not complete the verification. Please try again.',
  invalid_request: 'Something went wrong. Please try again.',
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
        title={ok ? 'You are verified' : 'Not verified'}
        message={ok ? 'Your identity was confirmed with BankID. We only store that you are verified, never your personal number.' : REASONS[reason ?? ''] ?? REASONS.invalid_request}
        actionLabel="Continue"
        onAction={() => router.replace('/')}
      />
    </Screen>
  );
}
