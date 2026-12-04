import { Linking } from 'react-native';
import { useState } from 'react';
import { ListRow } from '@/components/ui';
import { notify } from '@/lib/confirm';
import { features } from '@/lib/features';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';

async function openProviderUrl(getUrl: () => Promise<string>, title: string) {
  try {
    const url = await getUrl();
    await Linking.openURL(url);
  } catch (e) {
    notify(title, (e as Error).message);
  }
}

/** "Verify with BankID" row. Hidden behind a flag until BankID is configured server-side. */
export function IdentityRow({ verified, last }: { verified: boolean; last?: boolean }) {
  const [busy, setBusy] = useState(false);
  if (verified) return <ListRow icon="shield-checkmark-outline" label="Identity" value="Verified with BankID" last={last} />;
  return (
    <ListRow
      icon="shield-outline"
      label="Verify with BankID"
      value={features.bankid ? (busy ? 'Opening…' : undefined) : 'Coming soon'}
      last={last}
      onPress={async () => {
        if (!features.bankid) {
          return notify('BankID', 'Identity verification with BankID is coming soon. Verified profiles get a badge that customers can trust.');
        }
        setBusy(true);
        await openProviderUrl(() => api.startIdentityVerification(), 'BankID');
        setBusy(false);
      }}
    />
  );
}

/** Barber payouts (Stripe Connect Express). */
export function PayoutsRow({ barberId, last }: { barberId: string; last?: boolean }) {
  const [busy, setBusy] = useState(false);
  const { data: status } = useAsync(() => (features.payments ? api.getPayoutStatus(barberId) : Promise.resolve(null)), [barberId]);
  const value = !features.payments
    ? 'Coming soon'
    : busy
      ? 'Opening…'
      : !status
        ? 'Set up'
        : status.chargesEnabled && status.payoutsEnabled
          ? 'Active'
          : status.detailsSubmitted
            ? 'In review'
            : 'Finish setup';
  return (
    <ListRow
      icon="card-outline"
      label="Payouts"
      value={value}
      last={last}
      onPress={async () => {
        if (!features.payments) {
          return notify('Payouts', 'Card payments and payouts through Stripe are coming soon. Until then customers pay you at the appointment, and Cutline charges no commission.');
        }
        setBusy(true);
        await openProviderUrl(() => api.startPayoutOnboarding(), 'Payouts');
        setBusy(false);
      }}
    />
  );
}
