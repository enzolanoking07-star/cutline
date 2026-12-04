import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * Expo push registration. Only works in a development/production build with an EAS
 * projectId on a physical device; everywhere else it returns a reason instead of a token
 * so the UI can explain why push is unavailable (no fake tokens).
 */
export type PushRegistration = { token: string; platform: 'ios' | 'android' } | { unavailable: string };

export function easProjectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

export function pushSupported(): { ok: true } | { ok: false; reason: string } {
  if (Platform.OS === 'web') return { ok: false, reason: 'Push notifications are available in the iOS and Android apps.' };
  if (!Device.isDevice) return { ok: false, reason: 'Push notifications need a physical device.' };
  if (!easProjectId()) return { ok: false, reason: 'Push is not configured for this build yet (missing EAS project).' };
  return { ok: true };
}

let handlerSet = false;
export function configureForegroundHandler() {
  if (handlerSet || Platform.OS === 'web') return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }),
  });
}

/** Asks for permission (if needed) and returns this device's Expo push token. */
export async function registerForPush(askPermission: boolean): Promise<PushRegistration> {
  const support = pushSupported();
  if (!support.ok) return { unavailable: support.reason };

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Bookings',
      importance: AndroidImportance.HIGH,
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && askPermission) {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return { unavailable: 'Notifications are turned off for Cutline in your device settings.' };

  const { data } = await Notifications.getExpoPushTokenAsync({ projectId: easProjectId() });
  return { token: data, platform: Platform.OS === 'ios' ? 'ios' : 'android' };
}
