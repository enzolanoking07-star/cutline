import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { CutRequestCard } from '@/components/requests/CutRequestCard';
import { AppText, Button, Card, Chip, EmptyState, Screen, TextField } from '@/components/ui';
import { confirm, notify } from '@/lib/confirm';
import { dayLabel, parseKr, startsAtOn } from '@/lib/cutRequests';
import { formatPrice } from '@/lib/format';
import { locationLabel, serviceLocationsOf } from '@/lib/serviceLocations';
import { useAsync } from '@/lib/useAsync';
import { api, DataSourceError } from '@/services';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, spacing } from '@/theme';
import type { Barber, OpenCutRequest } from '@/types/models';

const MESSAGE_MAX = 200;

/** A barber answers one open request with a service, a time that day and a price. */
export default function AnswerCutRequest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const { invalidate } = useAppState();
  const barberId = session.barberId;
  const { data, loading } = useAsync(
    () => Promise.all([api.listOpenCutRequests(), barberId ? api.getBarber(barberId) : Promise.resolve(undefined)]),
    [id, barberId],
  );
  const request = data?.[0].find((r) => r.id === id);
  const barber = data?.[1];

  if (session.role !== 'barber') {
    return <EmptyState icon="person-outline" title="Endast för frisörer" actionLabel="Gå tillbaka" onAction={() => router.back()} />;
  }
  if (loading && !data) return <ActivityIndicator color={colors.text} style={{ flex: 1, backgroundColor: colors.background }} />;
  if (!request || !barber) {
    return <EmptyState icon="megaphone-outline" title="Förfrågan är inte längre öppen" actionLabel="Gå tillbaka" onAction={() => router.back()} />;
  }

  return <AnswerForm request={request} barber={barber} onDone={invalidate} />;
}

function AnswerForm({ request, barber, onDone }: { request: OpenCutRequest; barber: Barber; onDone: () => void }) {
  const services = barber.services.filter((s) => s.isActive);
  const [serviceId, setServiceId] = useState<string>();
  // Start from the earlier answer, or the customer's budget.
  const [time, setTime] = useState(() => {
    if (!request.myOffer) return '';
    const d = new Date(request.myOffer.startsAt);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const [price, setPrice] = useState(() => String(Math.round((request.myOffer?.priceMinor ?? request.budgetMinor) / 100)));
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  const placeOk = serviceLocationsOf(barber).includes(request.locationType);
  const chosen = serviceId ?? services[0]?.id;

  async function send() {
    const startsAt = startsAtOn(request.wantedDate, time);
    const priceMinor = parseKr(price);
    const problem = !chosen
      ? 'Lägg till en tjänst under Min profil först.'
      : !startsAt
        ? 'Skriv en tid, till exempel 14:30.'
        : priceMinor == null || priceMinor < 5000 || priceMinor > 300000
          ? 'Priset ska vara mellan 50 och 3 000 kr.'
          : null;
    setError(problem ?? undefined);
    if (problem) return;
    setSending(true);
    try {
      await api.makeCutOffer({ requestId: request.id, serviceId: chosen!, startsAt: startsAt!, priceMinor: priceMinor!, message: message.trim() || undefined });
      onDone();
      notify('Svaret är skickat', 'Kunden får en notis. Om kunden väljer dig blir det en bokning direkt.');
      router.back();
    } catch (e) {
      setError(e instanceof DataSourceError ? e.message : 'Kunde inte skicka. Försök igen.');
    } finally {
      setSending(false);
    }
  }

  async function withdraw() {
    const ok = await confirm('Dra tillbaka ditt svar?', 'Kunden kan inte längre välja dig för den här förfrågan.', 'Dra tillbaka', true);
    if (!ok) return;
    try {
      await api.withdrawCutOffer(request.id);
      onDone();
      router.back();
    } catch (e) {
      notify('Kunde inte dra tillbaka', (e as Error).message);
    }
  }

  return (
    <Screen
      edges={['bottom']}
      footer={
        <View style={styles.footer}>
          {!!error && (
            <AppText color="danger" style={{ marginBottom: spacing.sm }}>
              {error}
            </AppText>
          )}
          <Button
            title={placeOk ? `Skicka svar · ${formatPrice(parseKr(price) ?? 0)}` : `Lägg till "${locationLabel(request.locationType)}" först`}
            onPress={placeOk ? send : () => router.push('/settings/place')}
            loading={sending}
            fullWidth
            size="lg"
          />
        </View>
      }
    >
      <View style={{ gap: spacing.xl, paddingTop: spacing.lg }}>
        {!placeOk && (
          <Card style={{ gap: spacing.sm, borderColor: colors.warning }}>
            <AppText variant="bodyStrong">Kunden vill: {locationLabel(request.locationType)}</AppText>
            <AppText color="textSecondary">
              Du har inte valt den platsen under “Var klipper du?”. Lägg till den under Min profil och tryck Spara, så kan du svara.
            </AppText>
            <Button title="Ändra var jag klipper" variant="secondary" size="sm" onPress={() => router.push('/settings/place')} />
          </Card>
        )}
        <CutRequestCard {...request}>
          <AppText variant="caption" color="textMuted">
            Från {request.customerName}. Exakt adress får du bara om kunden väljer dig.
          </AppText>
        </CutRequestCard>

        <View style={{ gap: spacing.md }}>
          <AppText variant="heading">Vilken tjänst?</AppText>
          <View style={styles.chips}>
            {services.map((s) => (
              <Chip key={s.id} label={`${s.name} · ${s.durationMinutes} min`} selected={chosen === s.id} onPress={() => setServiceId(s.id)} />
            ))}
          </View>
        </View>

        <View style={{ gap: spacing.md }}>
          <AppText variant="heading">Tid {dayLabel(request.wantedDate)}</AppText>
          <TextField label="Klockslag" placeholder="t.ex. 14:30" value={time} onChangeText={setTime} maxLength={5} keyboardType="numbers-and-punctuation" />
        </View>

        <View style={{ gap: spacing.md }}>
          <AppText variant="heading">Ditt pris</AppText>
          <TextField
            label="Pris i kronor"
            value={price}
            onChangeText={(t) => setPrice(t.replace(/[^\d]/g, '').slice(0, 5))}
            keyboardType="number-pad"
            hint={`Kundens budget: ${formatPrice(request.budgetMinor)}`}
          />
        </View>

        <TextField
          label="Meddelande till kunden (valfritt)"
          placeholder="t.ex. Jag har gjort många sådana!"
          value={message}
          onChangeText={(t) => setMessage(t.slice(0, MESSAGE_MAX))}
          multiline
          hint={`${message.length}/${MESSAGE_MAX}`}
        />

        <View style={{ gap: spacing.sm }}>
          {request.myOffer?.status === 'sent' && <Button title="Dra tillbaka mitt svar" variant="ghost" size="sm" onPress={withdraw} />}
          <Button
            title="Anmäl förfrågan"
            variant="ghost"
            size="sm"
            icon="flag-outline"
            onPress={() => router.push({ pathname: '/report', params: { targetType: 'cut_request', targetId: request.id, subject: `Förfrågan från ${request.customerName}` } })}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
