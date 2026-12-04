import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerForPush } from '@/lib/push';
import { api } from './index';

const KEY = 'cutline.push.v1';

interface Stored {
  /** User preference; defaults to on (registration still needs OS permission). */
  enabled: boolean;
  token?: string;
}

async function read(): Promise<Stored> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<Stored>;
      return { enabled: v.enabled !== false, token: typeof v.token === 'string' ? v.token : undefined };
    }
  } catch {
    // corrupted storage -> defaults
  }
  return { enabled: true };
}

const write = (v: Stored) => AsyncStorage.setItem(KEY, JSON.stringify(v)).catch(() => undefined);

export const pushPreference = {
  async isEnabled() {
    return (await read()).enabled;
  },

  /**
   * Registers this device for the signed-in user. With `askPermission` false it only
   * succeeds when permission was already granted (used silently after sign-in).
   * Returns null on success, otherwise a user-facing reason.
   */
  async sync(askPermission: boolean): Promise<string | null> {
    const stored = await read();
    if (!stored.enabled && !askPermission) return null;
    const reg = await registerForPush(askPermission);
    if ('unavailable' in reg) return reg.unavailable;
    await api.registerPushToken(reg.token, reg.platform);
    await write({ enabled: true, token: reg.token });
    return null;
  },

  async disable() {
    const stored = await read();
    if (stored.token) await api.unregisterPushToken(stored.token).catch(() => undefined);
    await write({ enabled: false });
  },

  /** Called before sign-out so the next user on this device does not get our pushes. */
  async detach() {
    const stored = await read();
    if (stored.token) {
      await api.unregisterPushToken(stored.token).catch(() => undefined);
      await write({ enabled: stored.enabled });
    }
  },
};
