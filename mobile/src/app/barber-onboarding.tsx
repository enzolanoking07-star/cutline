import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AuthForm, FormMessage, LoadingScreen } from '@/components/auth';
import { homeForRole } from '@/components/navigation/roleHome';
import { useSwitchRole } from '@/components/account/SwitchRoleRow';
import { AppText, Button, Chip, TextField } from '@/components/ui';
import { locateShop } from '@/lib/geocode';
import { suggestCities, tidyCityName } from '@/lib/places';
import { LIMITS, validateProfile } from '@/lib/validation';
import { api, DataSourceError } from '@/services';
import { useSession } from '@/state/Session';
import { spacing } from '@/theme';

/** First-run setup for barber accounts: creates the barber profile (pending review). */
export default function BarberOnboarding() {
  const session = useSession();
  const [displayName, setDisplayName] = useState(session.context?.fullName ?? '');
  const [city, setCity] = useState('');
  const [areaName, setAreaName] = useState('');
  const [address, setAddress] = useState('');
  const [years, setYears] = useState('');
  const [bio, setBio] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'displayName' | 'city' | 'area' | 'address' | 'years' | 'bio', string>>>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const switchToCustomer = useSwitchRole('customer');

  const suggestions = suggestCities(city, 5).filter((c) => c.name !== city.trim());

  if (session.status === 'loading') return <LoadingScreen />;
  if (session.role !== 'barber') return <Redirect href={homeForRole(session.role, session.context)} />;
  if (session.barberId) return <Redirect href="/dashboard" />;

  const submit = async () => {
    const v = validateProfile({ displayName, bio, address, area: areaName, city, years: years || '0' });
    setErrors(v.errors);
    if (!v.valid) return;
    const cityName = tidyCityName(city);
    setError(undefined);
    setBusy(true);
    try {
      const place = await locateShop(address, cityName);
      if (!place) {
        setErrors({ city: 'Vi hittar inte staden. Kontrollera stavningen.' });
        return;
      }
      await api.createBarberProfile({
        displayName: displayName.trim(),
        area: areaName.trim() || cityName,
        city: cityName,
        address: address.trim(),
        location: place.location,
        bio: bio.trim(),
        yearsExperience: Number(years || 0),
      });
      await session.refresh();
      router.replace('/dashboard');
    } catch (e) {
      setError(e instanceof DataSourceError ? e.message : 'Något gick fel. Försök igen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthForm
      title="Skapa din frisörprofil"
      subtitle="Berätta för kunderna vem du är och var de hittar dig. Vi granskar nya profiler innan de syns i sökningen."
      footer={
        <View style={styles.footer}>
          <Pressable onPress={switchToCustomer.run} accessibilityRole="button">
            <AppText color="textMuted">{switchToCustomer.busy ? 'Byter…' : 'Jag vill hellre vara kund'}</AppText>
          </Pressable>
          <Pressable onPress={() => session.signOut()} accessibilityRole="button">
            <AppText color="textMuted">Logga ut</AppText>
          </Pressable>
        </View>
      }
    >
      {error && <FormMessage>{error}</FormMessage>}
      <TextField label="Namn som kunderna ser" value={displayName} onChangeText={setDisplayName} error={errors.displayName} maxLength={LIMITS.nameMax} />
      <View style={{ gap: spacing.sm }}>
        <TextField label="Stad" value={city} onChangeText={setCity} error={errors.city} maxLength={60} placeholder="t.ex. Göteborg" />
        {suggestions.length > 0 && (
          <View style={styles.chips}>
            {suggestions.map((c) => (
              <Chip key={c.name} label={c.name} onPress={() => setCity(c.name)} />
            ))}
          </View>
        )}
      </View>
      <TextField label="Gatuadress" value={address} onChangeText={setAddress} error={errors.address} maxLength={LIMITS.addressMax} placeholder="t.ex. Drottninggatan 52" autoComplete="street-address" hint="Privat. Kunden får den först när du har bekräftat en bokning." />
      <TextField label="Område / stadsdel (valfritt)" value={areaName} onChangeText={setAreaName} error={errors.area} maxLength={60} placeholder="t.ex. Södermalm" />
      <TextField label="Års erfarenhet" value={years} onChangeText={(t) => setYears(t.replace(/\D/g, '').slice(0, 2))} error={errors.years} keyboardType="number-pad" placeholder="0" />
      <TextField label="Om dig (valfritt)" value={bio} onChangeText={setBio} error={errors.bio} multiline maxLength={LIMITS.bioMax} placeholder="Din stil, dina specialiteter och vad kunderna kan förvänta sig." />
      <Button title="Skapa profil" onPress={submit} loading={busy} size="lg" />
    </AuthForm>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: { alignItems: 'center', gap: spacing.md },
});
