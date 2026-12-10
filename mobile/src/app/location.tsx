import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { FormMessage } from '@/components/auth';
import { AppText, Button, TextField } from '@/components/ui';
import { AREAS, Area } from '@/lib/areas';
import { geocodeAddress } from '@/lib/geocode';
import { CITIES, cityAsArea, suggestCities, tidyCityName } from '@/lib/places';
import { useUserLocation } from '@/state/Location';
import { colors, radius, screenPadding, spacing } from '@/theme';

/** Choose where to search from: device location, any Swedish city, or a Stockholm area. */
export default function LocationPicker() {
  const loc = useUserLocation();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/home'));
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const choose = (a: Area) => {
    loc.chooseArea(a);
    close();
  };
  const q = query.trim();
  const BIG = ['Stockholm', 'Göteborg', 'Malmö', 'Uppsala', 'Västerås', 'Örebro', 'Linköping', 'Helsingborg'];
  const cities = q ? suggestCities(q, 8) : CITIES.filter((c) => BIG.includes(c.name)).sort((a, b) => BIG.indexOf(a.name) - BIG.indexOf(b.name));
  const searchTyped = async () => {
    setSearching(true);
    setNotFound(false);
    const name = tidyCityName(q);
    const p = await geocodeAddress('', name);
    setSearching(false);
    if (p) choose({ name, city: name, location: p });
    else setNotFound(true);
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <AppText color="textSecondary">Avstånd och ”Närmast” räknas härifrån. Din position sparas aldrig på våra servrar.</AppText>

      <Button
        title={loc.source === 'device' ? 'Uppdatera min position' : 'Använd min nuvarande position'}
        icon="navigate"
        loading={loc.locating}
        onPress={async () => {
          if (await loc.useDeviceLocation()) close();
        }}
      />
      {loc.problem === 'denied' && (
        <View style={{ gap: spacing.sm }}>
          <FormMessage>Platsåtkomst är avstängd. Du kan slå på den i Inställningar eller välja en stad nedan.</FormMessage>
          {Platform.OS !== 'web' && <Button title="Öppna Inställningar" variant="ghost" size="sm" onPress={() => Linking.openSettings()} />}
        </View>
      )}
      {loc.problem === 'unavailable' && <FormMessage>Vi kunde inte hitta din position just nu. Välj en stad nedan eller försök igen.</FormMessage>}

      <View style={{ gap: spacing.sm }}>
        <AppText variant="label" color="textSecondary">
          Eller välj en stad
        </AppText>
        <TextField
          label="Sök stad"
          value={query}
          onChangeText={(t) => {
            setQuery(t);
            setNotFound(false);
          }}
          placeholder="t.ex. Göteborg"
          maxLength={60}
          returnKeyType="search"
          onSubmitEditing={() => q && (cities[0] ? choose(cityAsArea(cities[0])) : searchTyped())}
        />
        {cities.length > 0 && <PlaceList places={cities.map(cityAsArea)} selectedLabel={loc.source === 'area' ? loc.label : undefined} onPick={choose} />}
        {q.length > 1 && cities.length === 0 && <Button title={`Sök efter ”${q}”`} icon="search" variant="secondary" loading={searching} onPress={searchTyped} />}
        {notFound && <FormMessage>Vi hittade ingen stad som heter så i Sverige. Kontrollera stavningen.</FormMessage>}
      </View>

      {!q && (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="label" color="textSecondary">
            Områden i Stockholm
          </AppText>
          <PlaceList places={AREAS} selectedLabel={loc.source === 'area' ? loc.label : undefined} onPick={choose} />
        </View>
      )}
    </ScrollView>
  );
}

function PlaceList({ places, selectedLabel, onPick }: { places: Area[]; selectedLabel?: string; onPick: (a: Area) => void }) {
  return (
    <View style={styles.list}>
      {places.map((a, i) => {
        const selected = selectedLabel === a.name;
        return (
          <Pressable
            key={a.name}
            onPress={() => onPick(a)}
            accessibilityRole="button"
            accessibilityLabel={a.name}
            accessibilityState={{ selected }}
            style={({ pressed }) => [styles.row, i < places.length - 1 && styles.border, pressed && { backgroundColor: colors.surfaceRaised }]}
          >
            <Ionicons name="location-outline" size={18} color={colors.textSecondary} />
            <View style={{ flex: 1 }}>
              <AppText>{a.name}</AppText>
              {a.city !== a.name && (
                <AppText variant="caption" color="textMuted">
                  {a.city}
                </AppText>
              )}
            </View>
            {selected && <Ionicons name="checkmark" size={20} color={colors.text} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: screenPadding, gap: spacing.xl, paddingBottom: spacing.huge },
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 54 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
