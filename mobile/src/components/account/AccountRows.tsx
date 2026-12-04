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

/** "Verifiera med BankID" row. Hidden behind a flag until BankID is configured server-side. */
export function IdentityRow({ verified, last }: { verified: boolean; last?: boolean }) {
  const [busy, setBusy] = useState(false);
  if (verified) return <ListRow icon="shield-checkmark-outline" label="Identitet" value="Verifierad med BankID" last={last} />;
  return (
    <ListRow
      icon="shield-outline"
      label="Verifiera med BankID"
      value={features.bankid ? (busy ? 'Öppnar…' : undefined) : 'Kommer snart'}
      last={last}
      onPress={async () => {
        if (!features.bankid) {
          return notify('BankID', 'Identitetsverifiering med BankID kommer snart. Verifierade profiler får en märkning som kunderna kan lita på.');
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
    ? 'Kommer snart'
    : busy
      ? 'Öppnar…'
      : !status
        ? 'Kom igång'
        : status.chargesEnabled && status.payoutsEnabled
          ? 'Aktiv'
          : status.detailsSubmitted
            ? 'Granskas'
            : 'Slutför';
  return (
    <ListRow
      icon="card-outline"
      label="Utbetalningar"
      value={value}
      last={last}
      onPress={async () => {
        if (!features.payments) {
          return notify('Utbetalningar', 'Kortbetalningar och utbetalningar via Stripe kommer snart. Tills dess betalar kunderna dig på plats, och Cutline tar ingen provision.');
        }
        setBusy(true);
        await openProviderUrl(() => api.startPayoutOnboarding(), 'Utbetalningar');
        setBusy(false);
      }}
    />
  );
}
