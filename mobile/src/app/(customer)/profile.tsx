import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { FormMessage, SignInPrompt } from '@/components/auth';
import { AvatarEditor } from '@/components/media/PhotoEditors';
import { EmailToggle } from '@/components/notifications/EmailToggle';
import { PushToggle } from '@/components/notifications/PushToggle';
import { IdentityRow } from '@/components/account/AccountRows';
import { AppText, Button, Card, EmptyState, ListGroup, ListRow, Screen, TextField } from '@/components/ui';
import { isUpcoming } from '@/lib/bookingRules';
import { confirm, notify } from '@/lib/confirm';
import { supportEmail, supportMailto } from '@/lib/features';
import { LegalRows } from '@/components/account/LegalRows';
import { SwitchRoleRow } from '@/components/account/SwitchRoleRow';
import { formatMonthYear } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { validateFullName, validatePhone } from '@/lib/validation';
import { api, DataSourceError } from '@/services';
import { auth, AuthError } from '@/services/auth';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, spacing } from '@/theme';
import type { Profile } from '@/types/models';

function openSupport() {
  const url = supportMailto();
  if (!url) {
    notify('Hjälp och support', 'Supportkontakt är inte inställd i den här versionen än.');
    return;
  }
  Linking.openURL(url).catch(() => notify('Hjälp och support', `Mejla oss på ${supportEmail}.`));
}

export default function CustomerProfileScreen() {
  const { status } = useSession();
  if (status !== 'signedIn') {
    return <SignInPrompt title="Din profil" message="Logga in för att hantera ditt konto och dina bokningar." redirect="/profile" />;
  }
  return <CustomerProfile />;
}

function CustomerProfile() {
  const session = useSession();
  const { dataVersion, invalidate } = useAppState();
  const profile = useAsync(() => api.getMyProfile(), [dataVersion]);
  const { data: bookings } = useAsync(() => api.getMyBookings(), [dataVersion]);
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const me = profile.data;
  const upcoming = bookings?.filter((b) => isUpcoming(b)).length ?? 0;
  const completed = bookings?.filter((b) => b.status === 'completed').length ?? 0;

  if (!me) {
    return (
      <Screen scroll={false} contentStyle={{ justifyContent: 'center' }}>
        {profile.error ? (
          <EmptyState icon="cloud-offline-outline" title="Kunde inte hämta din profil" message={profile.error.message} actionLabel="Försök igen" onAction={profile.reload} />
        ) : null}
      </Screen>
    );
  }

  if (mode === 'edit') {
    return (
      <EditProfile
        me={me}
        onDone={async (changed) => {
          setMode('view');
          if (changed) {
            invalidate();
            await session.refresh();
          }
        }}
      />
    );
  }
  if (mode === 'delete') return <DeleteAccount email={me.email} onCancel={() => setMode('view')} />;

  return (
    <Screen>
      <View style={styles.header}>
        <AvatarEditor
          uri={me.avatarUrl}
          name={me.fullName}
          onChange={async (img) => {
            await api.setMyAvatar(img);
            invalidate();
          }}
        />
        <View style={{ alignItems: 'center', gap: 2 }}>
          <AppText variant="title">{me.fullName}</AppText>
          <AppText variant="caption" color="textSecondary">
            Medlem sedan {formatMonthYear(me.createdAt)}
          </AppText>
        </View>
      </View>

      <View style={styles.stats}>
        <Card style={styles.stat}>
          <AppText variant="title">{upcoming}</AppText>
          <AppText variant="caption" color="textSecondary">
            Kommande
          </AppText>
        </Card>
        <Card style={styles.stat}>
          <AppText variant="title">{completed}</AppText>
          <AppText variant="caption" color="textSecondary">
            Genomförda klippningar
          </AppText>
        </Card>
      </View>

      <View style={{ gap: spacing.xxl }}>
        <ListGroup title="Personuppgifter">
          <ListRow icon="person-outline" label="Namn" value={me.fullName} onPress={() => setMode('edit')} />
          <ListRow icon="mail-outline" label="E-post" value={me.email} />
          <ListRow icon="call-outline" label="Telefon" value={me.phone ?? 'Lägg till'} onPress={() => setMode('edit')} />
          <ListRow icon="location-outline" label="Ort" value={me.city ?? 'Lägg till'} onPress={() => setMode('edit')} last />
        </ListGroup>

        <ListGroup title="Bokningar">
          <ListRow icon="calendar-outline" label="Kommande tider" value={String(upcoming)} onPress={() => router.push('/bookings')} />
          <ListRow icon="time-outline" label="Bokningshistorik" onPress={() => router.push('/bookings')} />
          <ListRow icon="megaphone-outline" label="Mina förfrågningar" onPress={() => router.push('/requests')} last />
        </ListGroup>

        <ListGroup title="Inställningar">
          <ListRow icon="notifications-outline" label="Notiser" onPress={() => router.push('/notifications')} />
          <IdentityRow verified={!!me.identityVerifiedAt} />
          <ListRow icon="card-outline" label="Betalningar" value="Betala på plats" last onPress={() => notify('Betalningar', 'Just nu betalar du frisören på plats. Kortbetalning i appen kommer snart.')} />
        </ListGroup>

        <ListGroup title="Om Cutline">
          <LegalRows />
          <ListRow icon="help-circle-outline" label="Hjälp och support" last onPress={openSupport} />
        </ListGroup>

        <Card>
          <PushToggle />
          <EmailToggle />
        </Card>

        <ListGroup title="Konto">
          <SwitchRoleRow to="barber" />
          <ListRow
            icon="log-out-outline"
            label="Logga ut"
            onPress={async () => {
              await session.signOut();
              router.replace('/');
            }}
          />
          <ListRow icon="trash-outline" label="Radera konto" tone="danger" last onPress={() => setMode('delete')} />
        </ListGroup>
      </View>
    </Screen>
  );
}

function EditProfile({ me, onDone }: { me: Profile; onDone: (changed: boolean) => void }) {
  const [fullName, setFullName] = useState(me.fullName);
  const [phone, setPhone] = useState(me.phone ?? '');
  const [city, setCity] = useState(me.city ?? '');
  const [errors, setErrors] = useState<{ fullName?: string; phone?: string; city?: string }>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const next = { fullName: validateFullName(fullName), phone: validatePhone(phone), city: city.trim().length > 60 ? 'Högst 60 tecken' : undefined };
    setErrors(next);
    if (next.fullName || next.phone || next.city) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.updateMyProfile({ fullName: fullName.trim(), phone: phone.trim(), city: city.trim() });
      onDone(true);
    } catch (e) {
      setError(e instanceof DataSourceError ? e.message : 'Kunde inte spara. Försök igen.');
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ gap: spacing.lg, paddingTop: spacing.md }}>
        <AppText variant="title">Redigera profil</AppText>
        {error && <FormMessage>{error}</FormMessage>}
        <TextField label="För- och efternamn" value={fullName} onChangeText={setFullName} error={errors.fullName} autoComplete="name" />
        <TextField label="Telefon (valfritt)" value={phone} onChangeText={setPhone} error={errors.phone} keyboardType="phone-pad" autoComplete="tel" placeholder="+46 70 123 45 67" />
        <TextField label="Ort (valfritt)" value={city} onChangeText={setCity} error={errors.city} placeholder="Stockholm" />
        <Button title="Spara" onPress={save} loading={busy} />
        <Button title="Avbryt" variant="ghost" onPress={() => onDone(false)} disabled={busy} />
      </View>
    </Screen>
  );
}

function DeleteAccount({ email, onCancel }: { email: string; onCancel: () => void }) {
  const session = useSession();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const matches = typed.trim().toLowerCase() === 'radera';

  const submit = async () => {
    const ok = await confirm('Radera kontot permanent?', 'Det går inte att ångra.', 'Radera', true);
    if (!ok) return;
    setBusy(true);
    setError(undefined);
    try {
      await auth.deleteAccount();
      await session.signOut().catch(() => undefined);
      router.replace('/');
      notify('Kontot är raderat', 'Ditt konto och dina personuppgifter har tagits bort.');
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Kontot kunde inte raderas. Försök igen.');
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ gap: spacing.lg, paddingTop: spacing.md }}>
        <AppText variant="title">Radera konto</AppText>
        <AppText color="textSecondary">
          Detta raderar kontot {email} permanent. Dina kommande bokningar avbokas och frisörerna meddelas. Tidigare bokningar finns kvar hos frisörerna, utan ditt namn.
        </AppText>
        {error && <FormMessage>{error}</FormMessage>}
        <TextField label='Skriv "RADERA" för att bekräfta' value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} />
        <Button title="Radera mitt konto" variant="danger" onPress={submit} disabled={!matches} loading={busy} />
        <Button title="Avbryt" variant="ghost" onPress={onCancel} disabled={busy} />
        <AppText variant="caption" style={{ color: colors.textMuted }}>
          Enligt GDPR och App Store kan du radera ditt konto när som helst.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  stats: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.xxl },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
});
