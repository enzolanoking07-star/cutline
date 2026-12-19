import { useState } from 'react';
import { Section, SettingsPage, WithMyBarber } from '@/components/settings/SettingsPage';
import { TextField } from '@/components/ui';
import { notify } from '@/lib/confirm';
import { LIMITS, validateAbout } from '@/lib/validation';
import { api } from '@/services';
import type { Barber } from '@/types/models';

export default function AboutSettings() {
  return <WithMyBarber>{(barber, refresh) => <AboutForm key={barber.id} barber={barber} onSaved={refresh} />}</WithMyBarber>;
}

function AboutForm({ barber, onSaved }: { barber: Barber; onSaved: () => void }) {
  const [form, setForm] = useState({
    displayName: barber.displayName,
    bio: barber.bio,
    years: String(barber.yearsExperience),
    specialties: barber.specialties.join(', '),
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    const v = validateAbout(form);
    setErrors(v.errors);
    if (!v.valid) {
      notify('Kontrollera de markerade fälten');
      return false;
    }
    await api.updateBarberProfile(barber.id, {
      displayName: form.displayName.trim(),
      bio: form.bio.trim(),
      yearsExperience: Number(form.years),
      specialties: form.specialties.split(',').map((s) => s.trim()).filter(Boolean).slice(0, LIMITS.specialtiesMax),
    });
    onSaved();
    return true;
  }

  return (
    <SettingsPage onSave={save}>
      <Section title="Om dig" subtitle="Det här visas på din profil. Berätta kort vad du är bra på.">
        <TextField label="Visningsnamn" value={form.displayName} onChangeText={set('displayName')} error={errors.displayName} maxLength={LIMITS.nameMax} />
        <TextField label="Om mig" value={form.bio} onChangeText={set('bio')} multiline error={errors.bio} hint={`${form.bio.length}/${LIMITS.bioMax}`} maxLength={LIMITS.bioMax} />
        <TextField label="Års erfarenhet" value={form.years} onChangeText={set('years')} keyboardType="number-pad" error={errors.years} maxLength={2} />
        <TextField label="Specialiteter" value={form.specialties} onChangeText={set('specialties')} hint={`Separera med kommatecken, högst ${LIMITS.specialtiesMax}`} />
      </Section>
    </SettingsPage>
  );
}
