import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ShopLocation } from '@/components/barber/ShopLocation';
import { Section, SettingsPage, WithMyBarber } from '@/components/settings/SettingsPage';
import { Chip, TextField } from '@/components/ui';
import { CLIENTELE, clienteleOf, toggleClientele } from '@/lib/clientele';
import { notify } from '@/lib/confirm';
import { locateShop } from '@/lib/geocode';
import { tidyCityName } from '@/lib/places';
import { SERVICE_LOCATIONS, serviceLocationsOf, toggleServiceLocation } from '@/lib/serviceLocations';
import { LIMITS, validatePlace } from '@/lib/validation';
import { api } from '@/services';
import { spacing } from '@/theme';
import type { Barber, Clientele, ServiceLocation } from '@/types/models';

export default function PlaceSettings() {
  return <WithMyBarber>{(barber, refresh) => <PlaceForm key={barber.id} barber={barber} onSaved={refresh} />}</WithMyBarber>;
}

function PlaceForm({ barber, onSaved }: { barber: Barber; onSaved: () => void }) {
  const [form, setForm] = useState({ address: barber.address, city: barber.city, area: barber.area });
  const [clientele, setClientele] = useState<Clientele[]>(clienteleOf(barber));
  const [places, setPlaces] = useState<ServiceLocation[]>(serviceLocationsOf(barber));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    const v = validatePlace(form);
    setErrors(v.errors);
    if (!v.valid) {
      notify('Kontrollera de markerade fälten');
      return false;
    }
    const city = tidyCityName(form.city);
    const changed = form.address.trim() !== barber.address || city !== barber.city;
    const moved = changed ? (await locateShop(form.address, city))?.location : undefined;
    await api.updateBarberProfile(barber.id, {
      address: form.address.trim(),
      city,
      area: form.area.trim() || city,
      ...(moved && { location: moved }),
      clientele,
      serviceLocations: places,
    });
    onSaved();
    return true;
  }

  return (
    <SettingsPage onSave={save}>
      <Section title="Var klipper du?" subtitle="Kunden väljer en av dessa när hen bokar.">
        <View style={styles.chips} testID="manage-places">
          {SERVICE_LOCATIONS.map((l) => (
            <Chip key={l.key} label={l.label} selected={places.includes(l.key)} onPress={() => setPlaces((x) => toggleServiceLocation(x, l.key))} />
          ))}
        </View>
      </Section>

      <Section title="Vem klipper du?" subtitle="Kunderna kan filtrera på det här när de söker.">
        <View style={styles.chips}>
          {CLIENTELE.map((c) => (
            <Chip key={c.key} label={c.label} selected={clientele.includes(c.key)} onPress={() => setClientele((l) => toggleClientele(l, c.key))} />
          ))}
        </View>
      </Section>

      <Section title="Adress" subtitle="Gatuadressen är privat. Kunden får den först när du har bekräftat bokningen.">
        <TextField label="Gatuadress" value={form.address} onChangeText={set('address')} error={errors.address} maxLength={LIMITS.addressMax} />
        <TextField label="Stad" value={form.city} onChangeText={set('city')} error={errors.city} maxLength={60} />
        <TextField label="Område / stadsdel (valfritt)" value={form.area} onChangeText={set('area')} error={errors.area} maxLength={60} />
        <ShopLocation location={barber.location} onChange={(p) => api.updateBarberProfile(barber.id, { location: p }).then(onSaved)} />
      </Section>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
