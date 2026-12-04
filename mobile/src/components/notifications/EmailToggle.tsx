import { useEffect, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { AppText } from '@/components/ui';
import { notify } from '@/lib/confirm';
import { api } from '@/services';
import { colors, spacing } from '@/theme';

/** "E-postnotiser" switch: booking updates by email (sent server-side by send-email). */
export function EmailToggle() {
  const [enabled, setEnabled] = useState<boolean>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.getMyProfile().then(
      (p) => alive && setEnabled(p.emailNotifications ?? true),
      () => alive && setEnabled(undefined),
    );
    return () => {
      alive = false;
    };
  }, []);

  async function toggle(next: boolean) {
    setBusy(true);
    setEnabled(next);
    try {
      const p = await api.updateMyProfile({ emailNotifications: next });
      setEnabled(p.emailNotifications ?? next);
    } catch (e) {
      setEnabled(!next);
      notify('Kunde inte spara', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong">E-postnotiser</AppText>
        <AppText variant="caption" color="textSecondary">
          Bokningsförfrågningar, bekräftelser, avbokningar och påminnelser till din e-post.
        </AppText>
      </View>
      <Switch
        accessibilityLabel="E-postnotiser"
        value={!!enabled}
        disabled={enabled === undefined || busy}
        onValueChange={toggle}
        trackColor={{ true: colors.text, false: colors.surfaceHigh }}
        thumbColor={enabled ? colors.textInverse : colors.textSecondary}
        {...(Platform.OS === 'web' ? ({ activeThumbColor: colors.textInverse } as object) : null)}
      />
    </View>
  );
}
