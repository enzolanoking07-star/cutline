import { useEffect, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { AppText } from '@/components/ui';
import { notify } from '@/lib/confirm';
import { pushSupported } from '@/lib/push';
import { pushPreference } from '@/services/pushTokens';
import { colors, spacing } from '@/theme';

/** "Push notifications" switch for profile settings. In-app notifications always work. */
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
          notify('Push notifications', `${reason} You'll still see updates under Notifications.`);
          return;
        }
        setEnabled(true);
      } else {
        await pushPreference.disable();
        setEnabled(false);
      }
    } catch (e) {
      notify('Something went wrong', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong">Push notifications</AppText>
        <AppText variant="caption" color="textSecondary">
          {support.ok ? 'Booking requests, confirmations and reminders on this device.' : support.reason}
        </AppText>
      </View>
      <Switch
        accessibilityLabel="Push notifications"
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
