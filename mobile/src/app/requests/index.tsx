import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SignInPrompt } from '@/components/auth';
import { CutRequestCard } from '@/components/requests/CutRequestCard';
import { AppText, Avatar, Badge, Button, Divider, EmptyState, RatingBadge, Screen } from '@/components/ui';
import { confirm, notify } from '@/lib/confirm';
import { REQUEST_STATUS_LABEL } from '@/lib/cutRequests';
import { formatDuration, formatPrice, formatShortDate, formatTime } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { api, DataSourceError } from '@/services';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, spacing } from '@/theme';
import type { CutOffer, CutRequest } from '@/types/models';

export default function MyCutRequestsScreen() {
  const session = useSession();
  if (session.status !== 'signedIn') {
    return <SignInPrompt title="Logga in för att se dina förfrågningar" message="Skapa ett gratis konto eller logga in." redirect="/requests" />;
  }
  if (session.role !== 'customer') {
    return <EmptyState icon="person-outline" title="Endast för kundkonton" actionLabel="Gå tillbaka" onAction={() => router.back()} />;
  }
  return <MyCutRequests />;
}

function MyCutRequests() {
  const { dataVersion, invalidate } = useAppState();
  const { data, loading, error, reload } = useAsync(() => api.getMyCutRequests(), [dataVersion]);
  const [busy, setBusy] = useState<string>();

  async function accept(r: CutRequest, o: CutOffer) {
    const ok = await confirm(
      `Välja ${o.barberName}?`,
      `${o.serviceName} · ${formatShortDate(o.startsAt)} ${formatTime(o.startsAt)} · ${formatPrice(o.priceMinor)}. Det blir en bekräftad bokning.`,
      'Välj och boka',
    );
    if (!ok) return;
    setBusy(o.id);
    try {
      await api.acceptCutOffer(o.id);
      invalidate();
      notify('Bokat!', 'Du hittar tiden under Bokningar.');
    } catch (e) {
      notify('Kunde inte boka', e instanceof DataSourceError ? e.message : 'Försök igen.');
      reload();
    } finally {
      setBusy(undefined);
    }
  }

  async function remove(r: CutRequest) {
    const ok = await confirm('Ta bort förfrågan?', 'Frisörerna kan inte längre se eller svara på den.', 'Ta bort');
    if (!ok) return;
    setBusy(r.id);
    try {
      await api.cancelCutRequest(r.id);
      invalidate();
    } catch (e) {
      notify('Kunde inte ta bort', (e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  const list = data ?? [];
  return (
    <Screen
      edges={['bottom']}
      refreshing={loading && !!data}
      onRefresh={reload}
      footer={
        <View style={styles.footer}>
          <Button title="Ny förfrågan" icon="add" onPress={() => router.push('/requests/new')} fullWidth size="lg" />
        </View>
      }
    >
      <View style={{ gap: spacing.lg, paddingTop: spacing.lg }}>
        <AppText color="textSecondary">Lägg upp vad du vill ha. Frisörer svarar med tid och pris, och du väljer.</AppText>
        {loading && !data ? (
          <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
        ) : error && !data ? (
          <EmptyState icon="cloud-offline-outline" title="Kunde inte hämta" message={error.message} actionLabel="Försök igen" onAction={reload} />
        ) : list.length === 0 ? (
          <EmptyState icon="megaphone-outline" title="Inga förfrågningar än" message="Tryck på Ny förfrågan för att börja." />
        ) : (
          list.map((r) => (
            <CutRequestCard
              key={r.id}
              {...r}
              badge={<Badge label={REQUEST_STATUS_LABEL[r.status]} tone={r.status === 'open' ? 'warning' : r.status === 'booked' ? 'success' : 'textMuted'} />}
            >
              {r.status === 'open' && (
                <>
                  <Divider />
                  {r.offers.length === 0 ? (
                    <AppText variant="caption" color="textMuted">
                      Inga svar än. Du får en notis när en frisör svarar.
                    </AppText>
                  ) : (
                    <AppText variant="label">{r.offers.length === 1 ? '1 svar' : `${r.offers.length} svar`}</AppText>
                  )}
                  {r.offers.map((o) => (
                    <OfferRow key={o.id} offer={o} onAccept={() => accept(r, o)} loading={busy === o.id} />
                  ))}
                  <Button title="Ta bort förfrågan" variant="ghost" size="sm" onPress={() => remove(r)} loading={busy === r.id} />
                </>
              )}
              {r.status === 'booked' && (
                <Button title="Visa bokningen" variant="secondary" size="sm" onPress={() => router.push('/bookings')} />
              )}
            </CutRequestCard>
          ))
        )}
      </View>
    </Screen>
  );
}

function OfferRow({ offer: o, onAccept, loading }: { offer: CutOffer; onAccept: () => void; loading: boolean }) {
  return (
    <View style={styles.offer} testID="cut-offer">
      <View style={styles.offerHead}>
        <Avatar uri={o.barberAvatarUrl} name={o.barberName} size={36} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong" onPress={() => router.push({ pathname: '/barber/[id]', params: { id: o.barberId } })}>
            {o.barberName}
          </AppText>
          <RatingBadge average={o.ratingAverage} count={o.ratingCount} />
        </View>
        <AppText variant="heading">{formatPrice(o.priceMinor)}</AppText>
      </View>
      <AppText variant="caption" color="textSecondary">
        {o.serviceName} · {formatShortDate(o.startsAt)} kl {formatTime(o.startsAt)} · {formatDuration(o.durationMinutes)}
      </AppText>
      {!!o.message && <AppText color="textSecondary">“{o.message}”</AppText>}
      <Button title={`Välj ${o.barberName.split(' ')[0]}`} onPress={onAccept} loading={loading} size="sm" />
    </View>
  );
}

const styles = StyleSheet.create({
  offer: { gap: spacing.sm, paddingVertical: spacing.sm },
  offerHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
