import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AuthForm, FormMessage, LoadingScreen } from '@/components/auth';
import { homeForRole } from '@/components/navigation/roleHome';
import { AppText, Button, Chip, TextField } from '@/components/ui';
import { AREAS } from '@/lib/areas';
import { LIMITS, validateProfile } from '@/lib/validation';
import { api, DataSourceError } from '@/services';
import { useSession } from '@/state/Session';
import { spacing } from '@/theme';

/** First-run setup for barber accounts: creates the barber profile (pending review). */
export default function BarberOnboarding() {
  const session = useSession();
  const [displayName, setDisplayName] = useState(session.context?.fullName ?? '');
  const [areaName, setAreaName] = useState('');
  const [address, setAddress] = useState('');
  const [years, setYears] = useState('');
  const [bio, setBio] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'displayName' | 'area' | 'address' | 'years' | 'bio', string>>>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (session.status === 'loading') return <LoadingScreen />;
  if (session.role !== 'barber') return <Redirect href={homeForRole(session.role, session.context)} />;
  if (session.barberId) return <Redirect href="/dashboard" />;

  const submit = async () => {
    const v = validateProfile({ displayName, bio, address, area: areaName, years: years || '0' });
    setErrors(v.errors);
    if (!v.valid) return;
    const area = AREAS.find((a) => a.name === areaName)!;
    setError(undefined);
    setBusy(true);
    try {
      await api.createBarberProfile({
        displayName: displayName.trim(),
        area: area.name,
        city: area.city,
        address: address.trim(),
        location: area.location,
        bio: bio.trim(),
        yearsExperience: Number(years || 0),
      });
      await session.refresh();
      router.replace('/dashboard');
    } catch (e) {
      setError(e instanceof DataSourceError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthForm
      title="Set up your barber profile"
      subtitle="Tell customers who you are and where to find you. Our team reviews new profiles before they appear in search."
      footer={
        <Pressable onPress={() => session.signOut()} accessibilityRole="button">
          <AppText color="textMuted">Sign out</AppText>
        </Pressable>
      }
    >
      {error && <FormMessage>{error}</FormMessage>}
      <TextField label="Name shown to customers" value={displayName} onChangeText={setDisplayName} error={errors.displayName} maxLength={LIMITS.nameMax} />
      <View style={{ gap: spacing.sm }}>
        <AppText variant="label" color="textSecondary">
          Area
        </AppText>
        <View style={styles.chips}>
          {AREAS.map((a) => (
            <Chip key={a.name} label={a.name} selected={a.name === areaName} onPress={() => setAreaName(a.name)} />
          ))}
        </View>
        {errors.area && (
          <AppText variant="caption" color="danger">
            Choose your area
          </AppText>
        )}
      </View>
      <TextField label="Street address" value={address} onChangeText={setAddress} error={errors.address} maxLength={LIMITS.addressMax} placeholder="e.g. Drottninggatan 52" autoComplete="street-address" />
      <TextField label="Years of experience" value={years} onChangeText={(t) => setYears(t.replace(/\D/g, '').slice(0, 2))} error={errors.years} keyboardType="number-pad" placeholder="0" />
      <TextField label="About you (optional)" value={bio} onChangeText={setBio} error={errors.bio} multiline maxLength={LIMITS.bioMax} placeholder="Your style, specialities and what customers can expect." />
      <Button title="Create profile" onPress={submit} loading={busy} size="lg" />
    </AuthForm>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } });
