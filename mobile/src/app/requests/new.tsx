import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { SignInPrompt } from '@/components/auth';
import { DateStrip } from '@/components/booking/DateStrip';
import { AppText, Button, Chip, EmptyState, PressableScale, Screen, TextField } from '@/components/ui';
import { CLIENTELE } from '@/lib/clientele';
import { notify } from '@/lib/confirm';
import { budgetError, CUT_REQUEST, cutRequestError, parseKr, todayKey } from '@/lib/cutRequests';
import { pickImage } from '@/lib/pickImage';
import { HOME_ADDRESS_MAX, SERVICE_LOCATIONS } from '@/lib/serviceLocations';
import { useAsync } from '@/lib/useAsync';
import { api, DataSourceError } from '@/services';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, radius, spacing } from '@/theme';
import type { Clientele, LocalImage, ServiceLocation } from '@/types/models';

export default function NewCutRequestScreen() {
  const session = useSession();
  if (session.status !== 'signedIn') {
    return <SignInPrompt title="Logga in för att lägga en förfrågan" message="Skapa ett gratis konto eller logga in." redirect="/requests/new" />;
  }
  if (session.role !== 'customer') {
    return <EmptyState icon="person-outline" title="Endast för kundkonton" actionLabel="Gå tillbaka" onAction={() => router.back()} />;
  }
  return <NewCutRequestForm />;
}

function NewCutRequestForm() {
  const { invalidate } = useAppState();
  const { data: me } = useAsync(() => api.getMyProfile(), []);
  const days = useMemo(() => {
    const t = new Date();
    return Array.from({ length: CUT_REQUEST.daysAhead }, (_, i) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + i));
  }, []);

  const [image, setImage] = useState<LocalImage>();
  const [budget, setBudget] = useState('');
  const [day, setDay] = useState<Date>(days[1]);
  const [area, setArea] = useState('');
  const [city, setCity] = useState<string>();
  const [clientele, setClientele] = useState<Clientele>('men');
  const [place, setPlace] = useState<ServiceLocation>('salon');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  const cityValue = city ?? me?.city ?? 'Stockholm';
  const budgetMinor = parseKr(budget);

  async function choosePhoto() {
    try {
      const img = await pickImage('portfolio');
      if (img) setImage(img);
    } catch (e) {
      notify('Kunde inte använda bilden', (e as Error).message);
    }
  }

  async function send() {
    const input = {
      image,
      budgetMinor: budgetMinor ?? 0,
      wantedDate: todayKey(day),
      area,
      city: cityValue,
      locationType: place,
      clientele,
      note: note.trim() || undefined,
      address: place === 'customer_home' ? address : undefined,
    };
    const problem = budgetMinor == null ? budgetError(null) : cutRequestError(input);
    setError(problem ?? undefined);
    if (problem) return;
    setSending(true);
    try {
      await api.createCutRequest(input);
      invalidate();
      notify('Förfrågan är skickad', 'Frisörerna kan nu se den. Du får en notis när någon svarar.');
      if (router.canGoBack()) router.back();
      else router.replace('/requests');
    } catch (e) {
      setError(e instanceof DataSourceError ? e.message : 'Kunde inte skicka. Försök igen.');
    } finally {
      setSending(false);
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
          <Button title="Skicka förfrågan" onPress={send} loading={sending} fullWidth size="lg" />
        </View>
      }
    >
      <View style={{ gap: spacing.xl, paddingTop: spacing.lg }}>
        <AppText color="textSecondary">Berätta vad du vill ha. Frisörerna svarar med tid och pris, och du väljer den du gillar.</AppText>

        <Section title="Bild på frisyren (valfritt)">
          <PressableScale onPress={choosePhoto} accessibilityLabel={image ? 'Byt bild' : 'Lägg till bild'}>
            {image ? (
              <Image source={{ uri: image.uri }} style={styles.photo} />
            ) : (
              <View style={[styles.photo, styles.photoEmpty]}>
                <AppText color="textSecondary">+ Lägg till bild</AppText>
              </View>
            )}
          </PressableScale>
          <AppText variant="caption" color="textMuted">
            Bilden syns för frisörerna. Välj gärna en bild på frisyren, inte på ditt ansikte.
          </AppText>
        </Section>

        <Section title="Din budget">
          <TextField
            label="Budget i kronor"
            placeholder="t.ex. 250"
            keyboardType="number-pad"
            value={budget}
            onChangeText={(t) => setBudget(t.replace(/[^\d]/g, '').slice(0, 5))}
            hint={`Mellan ${CUT_REQUEST.budgetMinKr} och ${CUT_REQUEST.budgetMaxKr.toLocaleString('sv-SE')} kr`}
          />
        </Section>

        <Section title="Vilken dag?">
          <DateStrip days={days} selected={day} isClosed={() => false} onSelect={setDay} />
        </Section>

        <Section title="Var?">
          <TextField label="Område" placeholder="t.ex. Södermalm" value={area} onChangeText={setArea} maxLength={60} />
          <TextField label="Stad" value={cityValue} onChangeText={setCity} maxLength={60} />
          <View style={styles.chips}>
            {SERVICE_LOCATIONS.map((l) => (
              <Chip key={l.key} label={l.label} selected={place === l.key} onPress={() => setPlace(l.key)} />
            ))}
          </View>
          {place === 'customer_home' && (
            <TextField
              label="Din adress"
              placeholder="t.ex. Ringvägen 1, lgh 1102"
              value={address}
              onChangeText={(t) => setAddress(t.slice(0, HOME_ADDRESS_MAX))}
              hint="Frisörerna ser bara området. Adressen får bara den frisör du väljer."
              autoComplete="street-address"
            />
          )}
        </Section>

        <Section title="Vem ska klippas?">
          <View style={styles.chips}>
            {CLIENTELE.map((c) => (
              <Chip key={c.key} label={c.label} selected={clientele === c.key} onPress={() => setClientele(c.key)} />
            ))}
          </View>
        </Section>

        <Section title="Något mer? (valfritt)">
          <TextField
            label="Meddelande"
            placeholder="t.ex. kort på sidorna, längre ovanpå"
            value={note}
            onChangeText={(t) => setNote(t.slice(0, CUT_REQUEST.noteMax))}
            multiline
            hint={`${note.length}/${CUT_REQUEST.noteMax}`}
          />
        </Section>
      </View>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.md }}>
      <AppText variant="heading">{title}</AppText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  photo: { width: 140, height: 140, borderRadius: radius.md },
  photoEmpty: { backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
