import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, Card, IconButton, TextField } from '@/components/ui';
import { LIMITS, validateService } from '@/lib/validation';
import { api } from '@/services';
import { colors, spacing } from '@/theme';
import type { BarberService } from '@/types/models';

/** Inline form to add, edit or remove one service. Each service saves on its own. */
export function ServiceEditor({ barberId, service, onCancel, onSaved }: { barberId: string; service?: BarberService; onCancel: () => void; onSaved: (s: BarberService, removed?: boolean) => void }) {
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
      <View style={styles.head}>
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

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
