import { useEffect, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { AppText } from '@/components/ui';
import { notify } from '@/lib/confirm';
import { pushSupported } from '@/lib/push';
import { pushPreference } from '@/services/pushTokens';
import { colors, spacing } from '@/theme';

/** "Pushnotiser" switch for profile settings. In-app notifications always work. */
export function PushToggle() {
  const support = pushSupported();
  const [enabled, setEnabled] = useState<boolean>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    pushPreference.isEnabled().then(setEnabled);
  }, []);

  async function toggle(next: boolean) {
    setBusy(true);
    try {
      if (next) {
        const reason = await pushPreference.sync(true);
        if (reason) {
          notify('Pushnotiser', `${reason} Du ser fortfarande uppdateringar under Notiser.`);
          return;
        }
        setEnabled(true);
      } else {
        await pushPreference.disable();
        setEnabled(false);
      }
    } catch (e) {
      notify('Något gick fel', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong">Pushnotiser</AppText>
        <AppText variant="caption" color="textSecondary">
          {support.ok ? 'Bokningsförfrågningar, bekräftelser och påminnelser på den här enheten.' : support.reason}
        </AppText>
      </View>
      <Switch
        accessibilityLabel="Pushnotiser"
        value={support.ok && !!enabled}
        disabled={!support.ok || enabled === undefined || busy}
        onValueChange={toggle}
        trackColor={{ true: colors.text, false: colors.surfaceHigh }}
        thumbColor={enabled ? colors.textInverse : colors.textSecondary}
        {...(Platform.OS === 'web' ? ({ activeThumbColor: colors.textInverse } as object) : null)}
      />
    </View>
  );
}
