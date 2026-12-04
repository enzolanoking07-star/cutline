import { Ionicons } from '@expo/vector-icons';
import { PushToggle } from '@/components/notifications/PushToggle';
import { IdentityRow, PayoutsRow } from '@/components/account/AccountRows';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Switch, TextInput, View } from 'react-native';
import { ServiceRow } from '@/components/barber/ServiceRow';
import { ShopLocation } from '@/components/barber/ShopLocation';
import { AvatarEditor, CoverEditor, PortfolioEditor } from '@/components/media/PhotoEditors';
import { AppText, Button, Card, IconButton, ListGroup, ListRow, Screen, TextField } from '@/components/ui';
import { notify } from '@/lib/confirm';
import { useAsync } from '@/lib/useAsync';
import { LIMITS, validateProfile, validateService, validateTimeRange } from '@/lib/validation';
import { api } from '@/services';
import { useBarberId } from '@/hooks/useBarberId';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, radius, spacing, typography } from '@/theme';
import type { Barber, BarberService, WorkingHours } from '@/types/models';

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type DayRow = { open: boolean; start: string; end: string };

export default function ManageProfile() {
  const barberId = useBarberId();
  const { invalidate, dataVersion } = useAppState();
  const { signOut } = useSession();
  const { data: barber, loading } = useAsync(() => api.getBarber(barberId), [barberId, dataVersion]);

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
    years: String(barber.yearsExperience),
    specialties: barber.specialties.join(', '),
  });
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
    if (!p.valid || Object.keys(hourErrors).length) return notify('Please check the highlighted fields');

    setSaving(true);
    try {
      const specialties = form.specialties.split(',').map((s) => s.trim()).filter(Boolean).slice(0, LIMITS.specialtiesMax);
      const workingHours: WorkingHours[] = WEEK.filter((d) => hours[d].open).map((d) => ({ weekday: d, start: hours[d].start, end: hours[d].end }));
      await api.updateBarberProfile(barber.id, {
        displayName: form.displayName.trim(),
        bio: form.bio.trim(),
        address: form.address.trim(),
        area: form.area.trim(),
        yearsExperience: Number(form.years),
        specialties,
      });
      await api.setWorkingHours(barber.id, workingHours);
      onSaved();
      notify('Profile saved');
    } catch (e) {
      notify('Could not save', (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <Button title="Save changes" onPress={save} loading={saving} fullWidth />
        </View>
      }
    >
      <View style={styles.titleRow}>
        <AppText variant="title">My profile</AppText>
        <Button title="Preview" variant="secondary" size="sm" icon="eye-outline" onPress={() => router.push(`/barber/${barber.id}`)} />
      </View>

      <View style={styles.photo}>
        <AvatarEditor uri={barber.avatarUrl || undefined} name={barber.displayName} onChange={(img) => api.setBarberImage(barber.id, 'avatar', img).then(onSaved)} />
      </View>

      <Section title="Cover photo" subtitle="Shown at the top of your profile and in search results. Landscape (16:9).">
        <CoverEditor uri={barber.coverUrl || undefined} onChange={(img) => api.setBarberImage(barber.id, 'cover', img).then(onSaved)} />
      </Section>

      <Section title="Portfolio" subtitle="Show your best work. Photos are cropped square and resized before upload.">
        <PortfolioEditor
          items={barber.portfolio}
          onAdd={(img) => api.addPortfolioPhoto(barber.id, img).then(onSaved)}
          onRemove={(item) => api.removePortfolioPhoto(barber.id, item.id).then(onSaved)}
        />
      </Section>

      <Section title="About you">
        <TextField label="Display name" value={form.displayName} onChangeText={set('displayName')} error={errors.displayName} maxLength={LIMITS.nameMax} />
        <TextField label="Biography" value={form.bio} onChangeText={set('bio')} multiline error={errors.bio} hint={`${form.bio.length}/${LIMITS.bioMax}`} maxLength={LIMITS.bioMax} />
        <TextField label="Years of experience" value={form.years} onChangeText={set('years')} keyboardType="number-pad" error={errors.years} maxLength={2} />
        <TextField label="Specialties" value={form.specialties} onChangeText={set('specialties')} hint={`Comma separated, up to ${LIMITS.specialtiesMax}`} />
      </Section>

      <Section title="Location">
        <TextField label="Street address" value={form.address} onChangeText={set('address')} error={errors.address} maxLength={LIMITS.addressMax} />
        <TextField label="Area / neighbourhood" value={form.area} onChangeText={set('area')} error={errors.area} maxLength={60} />
        <ShopLocation location={barber.location} onChange={(p) => api.updateBarberProfile(barber.id, { location: p }).then(onSaved)} />
      </Section>

      <Section title="Services & prices">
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
          <Button title="Add service" variant="secondary" icon="add" onPress={() => setEditing('new')} />
        )}
      </Section>

      <Section title="Working hours" subtitle="Customers can only book inside these hours.">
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
                  accessibilityLabel={`${DAY_NAME[d]} open`}
                />
                <AppText style={{ width: 92 }} color={r.open ? 'text' : 'textMuted'}>
                  {DAY_NAME[d]}
                </AppText>
                {r.open ? (
                  <View style={styles.times}>
                    <TimeInput value={r.start} onChange={(start) => update({ start })} label={`${DAY_NAME[d]} opening`} />
                    <AppText color="textMuted">–</AppText>
                    <TimeInput value={r.end} onChange={(end) => update({ end })} label={`${DAY_NAME[d]} closing`} />
                  </View>
                ) : (
                  <AppText color="textMuted">Closed</AppText>
                )}
                {errors[`h${d}`] && <Ionicons name="alert-circle" size={18} color={colors.danger} />}
              </View>
            );
          })}
        </Card>
      </Section>

      <Section title="Notifications">
        <Card>
          <PushToggle />
        </Card>
        <ListGroup>
          <ListRow icon="notifications-outline" label="All notifications" onPress={() => router.push('/notifications')} />
          <ListRow icon="star-outline" label="Reviews and replies" last onPress={() => router.push('/my-reviews')} />
        </ListGroup>
      </Section>

      <Section title="Account">
        <ListGroup>
          <PayoutsRow barberId={barber.id} />
          <IdentityRow verified={!!barber.identityVerified} />
          <ListRow
            icon="log-out-outline"
            label="Sign out"
            last
            onPress={() => {
              onSignOut();
              router.replace('/');
            }}
          />
        </ListGroup>
      </Section>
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
        <AppText variant="heading">{service ? 'Edit service' : 'New service'}</AppText>
        <IconButton name="close" label="Close" size={32} onPress={onCancel} />
      </View>
      <TextField label="Name" value={name} onChangeText={(t) => { setName(t); setErrors({}); }} error={errors.name} placeholder="e.g. Skin fade" maxLength={LIMITS.serviceNameMax} />
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <TextField label="Minutes" value={duration} onChangeText={(t) => { setDuration(t); setErrors({}); }} keyboardType="number-pad" error={errors.duration} maxLength={3} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="Price (kr)" value={price} onChangeText={(t) => { setPrice(t); setErrors({}); }} keyboardType="decimal-pad" error={errors.price} maxLength={6} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {service && (
          <Button
            title="Remove"
            variant="danger"
            onPress={async () => {
              await api.removeService(barberId, service.id);
              onSaved(service, true);
            }}
            style={{ flex: 1 }}
          />
        )}
        <Button title="Save service" onPress={submit} loading={busy} style={{ flex: 2 }} />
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
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.md },
  photo: { alignItems: 'center', gap: spacing.md, marginTop: spacing.xl },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 58 },
  dayBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  times: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1, justifyContent: 'flex-end' },
  timeInput: { ...typography.bodyStrong, color: colors.text, backgroundColor: colors.surfaceRaised, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 6, width: 64, textAlign: 'center' },
  footer: { padding: spacing.lg, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.background },
});
