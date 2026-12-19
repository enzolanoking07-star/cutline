import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Platform, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Section, SettingsPage, WithMyBarber } from '@/components/settings/SettingsPage';
import { AppText, Card } from '@/components/ui';
import { notify } from '@/lib/confirm';
import { validateTimeRange } from '@/lib/validation';
import { api } from '@/services';
import { colors, radius, spacing, typography } from '@/theme';
import type { Barber } from '@/types/models';

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAME = ['Söndag', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag'];

type DayRow = { open: boolean; start: string; end: string };

export default function HoursSettings() {
  return <WithMyBarber>{(barber, refresh) => <HoursForm key={barber.id} barber={barber} onSaved={refresh} />}</WithMyBarber>;
}

function HoursForm({ barber, onSaved }: { barber: Barber; onSaved: () => void }) {
  const [hours, setHours] = useState<Record<number, DayRow>>(() =>
    Object.fromEntries(
      WEEK.map((d) => {
        const h = barber.workingHours.find((w) => w.weekday === d);
        return [d, { open: !!h, start: h?.start ?? '09:00', end: h?.end ?? '17:00' }];
      }),
    ),
  );
  const [errors, setErrors] = useState<Record<number, string>>({});

  async function save() {
    const found: Record<number, string> = {};
    WEEK.forEach((d) => {
      const err = hours[d].open ? validateTimeRange(hours[d].start, hours[d].end) : undefined;
      if (err) found[d] = err;
    });
    setErrors(found);
    const first = WEEK.find((d) => found[d]);
    if (first !== undefined) {
      notify('Kontrollera tiderna', `${DAY_NAME[first]}: ${found[first]}`);
      return false;
    }
    await api.setWorkingHours(
      barber.id,
      WEEK.filter((d) => hours[d].open).map((d) => ({ weekday: d, start: hours[d].start, end: hours[d].end })),
    );
    onSaved();
    return true;
  }

  return (
    <SettingsPage onSave={save}>
      <Section title="Arbetstider" subtitle="Kunder kan bara boka inom de här tiderna. Skriv tiderna som 09:00.">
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
                  <AppText color="textMuted" style={{ flex: 1, textAlign: 'right' }}>
                    Stängt
                  </AppText>
                )}
                {errors[d] && <Ionicons name="alert-circle" size={18} color={colors.danger} />}
              </View>
            );
          })}
        </Card>
      </Section>
    </SettingsPage>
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

const styles = StyleSheet.create({
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 58 },
  dayBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  times: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1, justifyContent: 'flex-end' },
  timeInput: { ...typography.bodyStrong, color: colors.text, backgroundColor: colors.surfaceRaised, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 6, width: 64, textAlign: 'center' },
});
