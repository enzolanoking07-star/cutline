import { router } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { CutRequestCard } from '@/components/requests/CutRequestCard';
import { AppText, Badge, Button, EmptyState, Screen } from '@/components/ui';
import { formatPrice, formatTime } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, spacing } from '@/theme';

/** Open customer requests: what they want, budget, day and area. */
export default function BarberCutRequests() {
  const { dataVersion } = useAppState();
  const session = useSession();
  const active = session.status === 'signedIn' && session.context?.barberStatus === 'active';
  const { data, loading, error, reload } = useAsync(
    () => (active ? api.listOpenCutRequests() : Promise.resolve([])),
    [dataVersion, active],
  );
  const list = data ?? [];

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.md }}>
        <AppText variant="title">Jobb från kunder</AppText>
        <AppText color="textSecondary">Kunder som söker en frisör. Svara med tid och pris, så kan kunden välja dig.</AppText>
        {!active ? (
          <EmptyState icon="hourglass-outline" title="Inte publicerad än" message="Du kan svara på förfrågningar när din profil är godkänd." />
        ) : loading && !data ? (
          <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
        ) : error && !data ? (
          <EmptyState icon="cloud-offline-outline" title="Kunde inte hämta" message={error.message} actionLabel="Försök igen" onAction={reload} />
        ) : list.length === 0 ? (
          <EmptyState icon="megaphone-outline" title="Inga förfrågningar just nu" message="Titta in igen senare." />
        ) : (
          list.map((r) => (
            <CutRequestCard
              key={r.id}
              {...r}
              badge={<AppText variant="caption" color="textMuted">{r.offerCount === 1 ? '1 svar' : `${r.offerCount} svar`}</AppText>}
            >
              <AppText variant="caption" color="textMuted">
                Från {r.customerName}
              </AppText>
              {r.myOffer?.status === 'sent' ? (
                <View style={{ gap: spacing.sm }}>
                  <Badge label={`Du har svarat: ${formatPrice(r.myOffer.priceMinor)} kl ${formatTime(r.myOffer.startsAt)}`} tone="success" />
                  <Button title="Ändra svar" variant="secondary" size="sm" onPress={() => router.push({ pathname: '/cut-request/[id]', params: { id: r.id } })} />
                </View>
              ) : (
                <Button title="Svara" size="sm" onPress={() => router.push({ pathname: '/cut-request/[id]', params: { id: r.id } })} />
              )}
            </CutRequestCard>
          ))
        )}
      </View>
    </Screen>
  );
}
