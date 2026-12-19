import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppText, Button, Screen } from '@/components/ui';
import { notify } from '@/lib/confirm';
import { useMyBarber } from '@/hooks/useMyBarber';
import { colors, spacing } from '@/theme';
import type { Barber } from '@/types/models';

/**
 * Loads the barber's own profile, then renders one settings page. The page component is
 * keyed by barber id so its form state starts from the loaded values and survives refetches.
 */
export function WithMyBarber({ children }: { children: (barber: Barber, refresh: () => void) => React.ReactNode }) {
  const { barber, loading, refresh } = useMyBarber();
  if (!barber) return loading ? <ActivityIndicator color={colors.text} style={{ flex: 1, backgroundColor: colors.background }} /> : null;
  return <>{children(barber, refresh)}</>;
}

/** A settings sub-page. With `onSave`, a sticky "Spara" button saves, confirms and goes back. */
export function SettingsPage({ intro, onSave, children }: { intro?: string; onSave?: () => Promise<boolean>; children: React.ReactNode }) {
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!onSave) return;
    setSaving(true);
    try {
      if (!(await onSave())) return;
      notify('Sparat');
      if (router.canGoBack()) router.back();
    } catch (e) {
      notify('Kunde inte spara', (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      edges={['bottom']}
      footer={
        onSave && (
          <View style={styles.footer}>
            <Button title="Spara" onPress={save} loading={saving} fullWidth />
          </View>
        )
      }
    >
      {intro && (
        <AppText variant="caption" color="textSecondary" style={{ marginTop: spacing.md }}>
          {intro}
        </AppText>
      )}
      {children}
    </Screen>
  );
}

export function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.xxl }}>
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
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.background },
});
