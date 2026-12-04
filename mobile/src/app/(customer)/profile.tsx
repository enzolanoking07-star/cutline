import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { FormMessage, SignInPrompt } from '@/components/auth';
import { AvatarEditor } from '@/components/media/PhotoEditors';
import { PushToggle } from '@/components/notifications/PushToggle';
import { IdentityRow } from '@/components/account/AccountRows';
import { AppText, Button, Card, EmptyState, ListGroup, ListRow, Screen, TextField } from '@/components/ui';
import { isUpcoming } from '@/lib/bookingRules';
import { confirm, notify } from '@/lib/confirm';
import { supportEmail, supportMailto } from '@/lib/features';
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
    notify('Help & support', 'Support contact is not configured for this build yet.');
    return;
  }
  Linking.openURL(url).catch(() => notify('Help & support', `Email us at ${supportEmail}.`));
}

export default function CustomerProfileScreen() {
  const { status } = useSession();
  if (status !== 'signedIn') {
    return <SignInPrompt title="Your profile" message="Sign in to manage your account and bookings." redirect="/profile" />;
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
          <EmptyState icon="cloud-offline-outline" title="Couldn't load your profile" message={profile.error.message} actionLabel="Try again" onAction={profile.reload} />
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
            Member since {formatMonthYear(me.createdAt)}
          </AppText>
        </View>
      </View>

      <View style={styles.stats}>
        <Card style={styles.stat}>
          <AppText variant="title">{upcoming}</AppText>
          <AppText variant="caption" color="textSecondary">
            Upcoming
          </AppText>
        </Card>
        <Card style={styles.stat}>
          <AppText variant="title">{completed}</AppText>
          <AppText variant="caption" color="textSecondary">
            Completed cuts
          </AppText>
        </Card>
      </View>

      <View style={{ gap: spacing.xxl }}>
        <ListGroup title="Personal information">
          <ListRow icon="person-outline" label="Name" value={me.fullName} onPress={() => setMode('edit')} />
          <ListRow icon="mail-outline" label="Email" value={me.email} />
          <ListRow icon="call-outline" label="Phone" value={me.phone ?? 'Add'} onPress={() => setMode('edit')} />
          <ListRow icon="location-outline" label="City" value={me.city ?? 'Add'} onPress={() => setMode('edit')} last />
        </ListGroup>

        <ListGroup title="Bookings">
          <ListRow icon="calendar-outline" label="Upcoming appointments" value={String(upcoming)} onPress={() => router.push('/bookings')} />
          <ListRow icon="time-outline" label="Booking history" onPress={() => router.push('/bookings')} last />
        </ListGroup>

        <ListGroup title="Settings">
          <ListRow icon="notifications-outline" label="Notifications" onPress={() => router.push('/notifications')} />
          <IdentityRow verified={!!me.identityVerifiedAt} />
          <ListRow icon="card-outline" label="Payments" value="Pay at appointment" onPress={() => notify('Payments', 'For now you pay the barber at the appointment. Card payment in the app is coming soon.')} />
          <ListRow icon="help-circle-outline" label="Help & support" last onPress={openSupport} />
        </ListGroup>

        <Card>
          <PushToggle />
        </Card>

        <ListGroup title="Account">
          <ListRow
            icon="log-out-outline"
            label="Sign out"
            onPress={async () => {
              await session.signOut();
              router.replace('/');
            }}
          />
          <ListRow icon="trash-outline" label="Delete account" tone="danger" last onPress={() => setMode('delete')} />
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
    const next = { fullName: validateFullName(fullName), phone: validatePhone(phone), city: city.trim().length > 60 ? 'Max 60 characters' : undefined };
    setErrors(next);
    if (next.fullName || next.phone || next.city) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.updateMyProfile({ fullName: fullName.trim(), phone: phone.trim(), city: city.trim() });
      onDone(true);
    } catch (e) {
      setError(e instanceof DataSourceError ? e.message : 'Could not save. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ gap: spacing.lg, paddingTop: spacing.md }}>
        <AppText variant="title">Edit profile</AppText>
        {error && <FormMessage>{error}</FormMessage>}
        <TextField label="Full name" value={fullName} onChangeText={setFullName} error={errors.fullName} autoComplete="name" />
        <TextField label="Phone (optional)" value={phone} onChangeText={setPhone} error={errors.phone} keyboardType="phone-pad" autoComplete="tel" placeholder="+46 70 123 45 67" />
        <TextField label="City (optional)" value={city} onChangeText={setCity} error={errors.city} placeholder="Stockholm" />
        <Button title="Save" onPress={save} loading={busy} />
        <Button title="Cancel" variant="ghost" onPress={() => onDone(false)} disabled={busy} />
      </View>
    </Screen>
  );
}

function DeleteAccount({ email, onCancel }: { email: string; onCancel: () => void }) {
  const session = useSession();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const matches = typed.trim().toLowerCase() === 'delete';

  const submit = async () => {
    const ok = await confirm('Delete account permanently?', 'This cannot be undone.', 'Delete', true);
    if (!ok) return;
    setBusy(true);
    setError(undefined);
    try {
      await auth.deleteAccount();
      await session.signOut().catch(() => undefined);
      router.replace('/');
      notify('Account deleted', 'Your account and personal data have been removed.');
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Your account could not be deleted. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ gap: spacing.lg, paddingTop: spacing.md }}>
        <AppText variant="title">Delete account</AppText>
        <AppText color="textSecondary">
          This permanently deletes the account {email}. Your upcoming bookings are cancelled and the barbers are notified. Past bookings stay in the barbers&apos; records without your name.
        </AppText>
        {error && <FormMessage>{error}</FormMessage>}
        <TextField label='Type "DELETE" to confirm' value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} />
        <Button title="Delete my account" variant="danger" onPress={submit} disabled={!matches} loading={busy} />
        <Button title="Cancel" variant="ghost" onPress={onCancel} disabled={busy} />
        <AppText variant="caption" style={{ color: colors.textMuted }}>
          Required by GDPR and the App Store: you can delete your account at any time.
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
