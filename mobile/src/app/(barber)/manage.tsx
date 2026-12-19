import { Ionicons } from '@expo/vector-icons';
import { EmailToggle } from '@/components/notifications/EmailToggle';
import { CLIENTELE, clienteleOf, toggleClientele } from '@/lib/clientele';
import { SERVICE_LOCATIONS, serviceLocationsOf, toggleServiceLocation } from '@/lib/serviceLocations';
import { PushToggle } from '@/components/notifications/PushToggle';
import { IdentityRow, PayoutsRow } from '@/components/account/AccountRows';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Switch, TextInput, View } from 'react-native';
import { ServiceRow } from '@/components/barber/ServiceRow';
import { ShopLocation } from '@/components/barber/ShopLocation';
import { AvatarEditor, CoverEditor, PortfolioEditor } from '@/components/media/PhotoEditors';
import { AppText, Button, Card, Chip, IconButton, ListGroup, ListRow, PressableScale, Screen, Segmented, TextField } from '@/components/ui';
import { ManageTab, profileStrength } from '@/lib/profileStrength';
import { LegalRows } from '@/components/account/LegalRows';
import { SwitchRoleRow } from '@/components/account/SwitchRoleRow';
import { notify } from '@/lib/confirm';
import { useAsync } from '@/lib/useAsync';
import { locateShop } from '@/lib/geocode';
import { tidyCityName } from '@/lib/places';
import { LIMITS, validateProfile, validateService, validateTimeRange } from '@/lib/validation';
import { api } from '@/services';
import { useBarberId } from '@/hooks/useBarberId';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, radius, spacing, typography } from '@/theme';
import type { Barber, BarberService, Clientele, ServiceLocation, WorkingHours } from '@/types/models';

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAME = ['Söndag', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag'];

type DayRow = { open: boolean; start: string; end: string };

export default function ManageProfile() {
  const barberId = useBarberId();
  const { invalidate, dataVersion } = useAppState();
  const { signOut } = useSession();
  // The street address and exact position are private: load them separately for the owner's form.
  const { data: barber, loading } = useAsync(
    () =>
      Promise.all([api.getBarber(barberId), api.getMyBarberLocation()]).then(([b, own]) =>
        b && own ? { ...b, address: own.address, location: own.location } : b,
      ),
    [barberId, dataVersion],
  );

  // Keep the form mounted while refetching so unsaved edits survive a photo upload.
  if (!barber) return loading ? <ActivityIndicator color={colors.text} style={{ flex: 1, backgroundColor: colors.background }} /> : null;
  return <ManageForm key={barber.id} barber={barber} onSaved={invalidate} onSignOut={signOut} />;
}

function ManageForm({ barber, onSaved, onSignOut }: { barber: Barber; onSaved: () => void; onSignOut: () => void }) {
  const [form, setForm] = useState({
    displayName: barber.displayName,
    bio: barber.bio,
    address: barber.address,
    area: barber.area,
    city: barber.city,
    years: String(barber.yearsExperience),
    specialties: barber.specialties.join(', '),
  });
  const [clientele, setClientele] = useState<Clientele[]>(clienteleOf(barber));
  const [places, setPlaces] = useState<ServiceLocation[]>(serviceLocationsOf(barber));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [services, setServices] = useState<BarberService[]>(barber.services.filter((s) => s.isActive));
  const [editing, setEditing] = useState<BarberService | 'new' | null>(null);
  const [hours, setHours] = useState<Record<number, DayRow>>(() =>
    Object.fromEntries(
      WEEK.map((d) => {
        const h = barber.workingHours.find((w) => w.weekday === d);
        return [d, { open: !!h, start: h?.start ?? '09:00', end: h?.end ?? '17:00' }];
      }),
    ),
  );
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<ManageTab>('profile');
  const strength = profileStrength({
    ...barber,
    bio: form.bio,
    address: form.address,
    specialties: form.specialties.split(',').map((x) => x.trim()).filter(Boolean),
    services,
    workingHours: WEEK.filter((d) => hours[d].open).map((d) => ({ weekday: d, start: hours[d].start, end: hours[d].end })),
  });
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    const p = validateProfile(form);
    const hourErrors: Record<string, string> = {};
    WEEK.forEach((d) => {
      const r = hours[d];
      const err = r.open ? validateTimeRange(r.start, r.end) : undefined;
      if (err) hourErrors[`h${d}`] = err;
    });
    setErrors({ ...p.errors, ...hourErrors });
    if (!p.valid || Object.keys(hourErrors).length) {
      setTab(!p.valid ? 'profile' : 'services');
      return notify('Kontrollera de markerade fälten');
    }

    setSaving(true);
    try {
      const specialties = form.specialties.split(',').map((s) => s.trim()).filter(Boolean).slice(0, LIMITS.specialtiesMax);
      const cityName = tidyCityName(form.city);
      const changed = form.address.trim() !== barber.address || cityName !== barber.city;
      const moved = changed ? (await locateShop(form.address, cityName))?.location : undefined;
      const workingHours: WorkingHours[] = WEEK.filter((d) => hours[d].open).map((d) => ({ weekday: d, start: hours[d].start, end: hours[d].end }));
      await api.updateBarberProfile(barber.id, {
        displayName: form.displayName.trim(),
        bio: form.bio.trim(),
        address: form.address.trim(),
        area: form.area.trim() || cityName,
        city: cityName,
        ...(moved && { location: moved }),
        yearsExperience: Number(form.years),
        specialties,
        clientele,
        serviceLocations: places,
      });
      await api.setWorkingHours(barber.id, workingHours);
      onSaved();
      notify('Profilen är sparad');
    } catch (e) {
      notify('Kunde inte spara', (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      footer={
        tab === 'account' ? undefined : (
          <View style={styles.footer}>
            <Button title="Spara ändringar" onPress={save} loading={saving} fullWidth />
          </View>
        )
      }
    >
      <View style={styles.titleRow}>
        <AppText variant="title">Min profil</AppText>
        <Button title="Förhandsvisa" variant="secondary" size="sm" icon="eye-outline" onPress={() => router.push(`/barber/${barber.id}`)} />
      </View>

      {strength.missing.length > 0 && (
        <Card style={{ gap: spacing.sm, marginTop: spacing.lg }}>
          <View style={styles.strengthHead}>
            <AppText style={{ fontWeight: '700' }}>Din profil är {strength.percent} % klar</AppText>
            <Ionicons name="sparkles-outline" size={18} color={colors.accent} />
          </View>
          <View style={styles.strengthBar}>
            <View style={[styles.strengthFill, { width: `${strength.percent}%` }]} />
          </View>
          <AppText variant="caption" color="textSecondary">
            Kompletta profiler får fler bokningar. Det här saknas:
          </AppText>
          {strength.missing.map((m) => (
            <PressableScale key={m.key} onPress={() => setTab(m.tab)} style={styles.missingRow} accessibilityLabel={m.label}>
              <Ionicons name="ellipse-outline" size={16} color={colors.textMuted} />
              <AppText variant="caption" style={{ flex: 1 }}>
                {m.label}
              </AppText>
              <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
            </PressableScale>
          ))}
        </Card>
      )}

      <View style={{ marginTop: spacing.lg }}>
        <Segmented
          options={[
            { key: 'profile', label: 'Profil' },
            { key: 'services', label: 'Tjänster och tider' },
            { key: 'account', label: 'Konto' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      {tab === 'profile' && (
        <>
          <View style={styles.photo}>
            <AvatarEditor uri={barber.avatarUrl || undefined} name={barber.displayName} onChange={(img) => api.setBarberImage(barber.id, 'avatar', img).then(onSaved)} />
          </View>

          <Section title="Omslagsbild" subtitle="Visas överst på din profil och i sökresultaten. Liggande format (16:9).">
            <CoverEditor uri={barber.coverUrl || undefined} onChange={(img) => api.setBarberImage(barber.id, 'cover', img).then(onSaved)} />
          </Section>

          <Section title="Portfolio" subtitle="Visa upp ditt bästa arbete. Bilderna beskärs kvadratiskt och förminskas före uppladdning.">
            <PortfolioEditor
              items={barber.portfolio}
              onAdd={(img) => api.addPortfolioPhoto(barber.id, img).then(onSaved)}
              onRemove={(item) => api.removePortfolioPhoto(barber.id, item.id).then(onSaved)}
            />
          </Section>

          <Section title="Om dig">
            <TextField label="Visningsnamn" value={form.displayName} onChangeText={set('displayName')} error={errors.displayName} maxLength={LIMITS.nameMax} />
            <TextField label="Om mig" value={form.bio} onChangeText={set('bio')} multiline error={errors.bio} hint={`${form.bio.length}/${LIMITS.bioMax}`} maxLength={LIMITS.bioMax} />
            <TextField label="Års erfarenhet" value={form.years} onChangeText={set('years')} keyboardType="number-pad" error={errors.years} maxLength={2} />
            <TextField label="Specialiteter" value={form.specialties} onChangeText={set('specialties')} hint={`Separera med kommatecken, högst ${LIMITS.specialtiesMax}`} />
          </Section>

          <Section title="Vem klipper du?" subtitle="Kunderna kan filtrera på det här när de söker.">
            <View style={styles.clientele}>
              {CLIENTELE.map((c) => (
                <Chip key={c.key} label={c.label} selected={clientele.includes(c.key)} onPress={() => setClientele((l) => toggleClientele(l, c.key))} />
              ))}
            </View>
          </Section>

          <Section title="Var klipper du?" subtitle="Kunden väljer en av dessa när hen bokar.">
            <View style={styles.clientele} testID="manage-places">
              {SERVICE_LOCATIONS.map((l) => (
                <Chip key={l.key} label={l.label} selected={places.includes(l.key)} onPress={() => setPlaces((x) => toggleServiceLocation(x, l.key))} />
              ))}
            </View>
          </Section>

          <Section title="Plats" subtitle="Gatuadressen är privat. Kunden får den först när du har bekräftat bokningen.">
            <TextField label="Gatuadress" value={form.address} onChangeText={set('address')} error={errors.address} maxLength={LIMITS.addressMax} />
            <TextField label="Stad" value={form.city} onChangeText={set('city')} error={errors.city} maxLength={60} />
            <TextField label="Område / stadsdel (valfritt)" value={form.area} onChangeText={set('area')} error={errors.area} maxLength={60} />
            <ShopLocation location={barber.location} onChange={(p) => api.updateBarberProfile(barber.id, { location: p }).then(onSaved)} />
          </Section>

        </>
      )}

      {tab === 'services' && (
        <>
          <Section title="Tjänster och priser">
            {services.map((s) => (
              <ServiceRow key={s.id} service={s} trailing="book" onPress={() => setEditing(s)} />
            ))}
            {editing ? (
              <ServiceEditor
                barberId={barber.id}
                service={editing === 'new' ? undefined : editing}
                onCancel={() => setEditing(null)}
                onSaved={(s, removed) => {
                  setServices((list) => (removed ? list.filter((x) => x.id !== s.id) : list.some((x) => x.id === s.id) ? list.map((x) => (x.id === s.id ? s : x)) : [...list, s]));
                  setEditing(null);
                  onSaved();
                }}
              />
            ) : (
              <Button title="Lägg till tjänst" variant="secondary" icon="add" onPress={() => setEditing('new')} />
            )}
          </Section>

          <Section title="Arbetstider" subtitle="Kunder kan bara boka inom de här tiderna.">
            <Card padded={false}>
              {WEEK.map((d, i) => {
                const r = hours[d];
                const update = (patch: Partial<DayRow>) => setHours((h) => ({ ...h, [d]: { ...h[d], ...patch } }));
                return (
                  <View key={d} style={[styles.dayRow, i < WEEK.length - 1 && styles.dayBorder]}>
                    <Switch
                      value={r.open}
                      onValueChange={(open) => update({ open })}
                      trackColor={{ true: colors.text, false: colors.surfaceHigh }}
                      thumbColor={r.open ? colors.background : colors.textMuted}
                      {...(Platform.OS === 'web' ? ({ activeThumbColor: colors.background } as object) : null)}
                      accessibilityLabel={`${DAY_NAME[d]} öppet`}
                    />
                    <AppText style={{ width: 92 }} color={r.open ? 'text' : 'textMuted'}>
                      {DAY_NAME[d]}
                    </AppText>
                    {r.open ? (
                      <View style={styles.times}>
                        <TimeInput value={r.start} onChange={(start) => update({ start })} label={`${DAY_NAME[d]} öppnar`} />
                        <AppText color="textMuted">–</AppText>
                        <TimeInput value={r.end} onChange={(end) => update({ end })} label={`${DAY_NAME[d]} stänger`} />
                      </View>
                    ) : (
                      <AppText color="textMuted">Stängt</AppText>
                    )}
                    {errors[`h${d}`] && <Ionicons name="alert-circle" size={18} color={colors.danger} />}
                  </View>
                );
              })}
            </Card>
          </Section>

        </>
      )}

      {tab === 'account' && (
        <>
          <Section title="Notiser">
            <Card>
              <PushToggle />
              <EmailToggle />
            </Card>
            <ListGroup>
              <ListRow icon="notifications-outline" label="Alla notiser" onPress={() => router.push('/notifications')} />
              <ListRow icon="star-outline" label="Recensioner och svar" last onPress={() => router.push('/my-reviews')} />
            </ListGroup>
          </Section>

          <Section title="Konto">
            <ListGroup>
              <PayoutsRow barberId={barber.id} />
              <IdentityRow verified={!!barber.identityVerified} />
              <LegalRows barber />
              <SwitchRoleRow to="customer" />
              <ListRow
                icon="log-out-outline"
                label="Logga ut"
                last
                onPress={() => {
                  onSignOut();
                  router.replace('/');
                }}
              />
            </ListGroup>
          </Section>
        </>
      )}
    </Screen>
  );
}

function ServiceEditor({ barberId, service, onCancel, onSaved }: { barberId: string; service?: BarberService; onCancel: () => void; onSaved: (s: BarberService, removed?: boolean) => void }) {
  const [name, setName] = useState(service?.name ?? '');
  const [duration, setDuration] = useState(service ? String(service.durationMinutes) : '30');
  const [price, setPrice] = useState(service ? String(service.priceMinor / 100) : '');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);

  async function submit() {
    const v = validateService({ name, duration, price });
    if (!v.valid) return setErrors(v.errors);
    setBusy(true);
    try {
      const saved = await api.upsertService(barberId, { id: service?.id ?? '', name: v.value.name, durationMinutes: v.value.durationMinutes, priceMinor: v.value.priceMinor, description: service?.description, isActive: true });
      onSaved(saved);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: spacing.md, borderColor: colors.borderStrong }}>
      <View style={styles.titleRow}>
        <AppText variant="heading">{service ? 'Redigera tjänst' : 'Ny tjänst'}</AppText>
        <IconButton name="close" label="Stäng" size={32} onPress={onCancel} />
      </View>
      <TextField label="Namn" value={name} onChangeText={(t) => { setName(t); setErrors({}); }} error={errors.name} placeholder="t.ex. Skin fade" maxLength={LIMITS.serviceNameMax} />
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <TextField label="Minuter" value={duration} onChangeText={(t) => { setDuration(t); setErrors({}); }} keyboardType="number-pad" error={errors.duration} maxLength={3} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="Pris (kr)" value={price} onChangeText={(t) => { setPrice(t); setErrors({}); }} keyboardType="decimal-pad" error={errors.price} maxLength={6} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {service && (
          <Button
            title="Ta bort"
            variant="danger"
            onPress={async () => {
              await api.removeService(barberId, service.id);
              onSaved(service, true);
            }}
            style={{ flex: 1 }}
          />
        )}
        <Button title="Spara tjänst" onPress={submit} loading={busy} style={{ flex: 2 }} />
      </View>
    </Card>
  );
}

function TimeInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <TextInput
      value={value}
      onChangeText={(t) => onChange(t.replace(/[^\d:]/g, '').slice(0, 5))}
      style={styles.timeInput}
      keyboardType="numbers-and-punctuation"
      accessibilityLabel={label}
      maxLength={5}
      placeholder="09:00"
      placeholderTextColor={colors.textMuted}
    />
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.xxxl }}>
      <View>
        <AppText variant="heading">{title}</AppText>
        {subtitle && (
          <AppText variant="caption" color="textSecondary">
            {subtitle}
          </AppText>
        )}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clientele: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.md },
  photo: { alignItems: 'center', gap: spacing.md, marginTop: spacing.xl },
  strengthHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  strengthBar: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  strengthFill: { height: '100%', backgroundColor: colors.accent, borderRadius: radius.pill },
  missingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 58 },
  dayBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  times: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1, justifyContent: 'flex-end' },
  timeInput: { ...typography.bodyStrong, color: colors.text, backgroundColor: colors.surfaceRaised, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 6, width: 64, textAlign: 'center' },
  footer: { padding: spacing.lg, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.background },
});
