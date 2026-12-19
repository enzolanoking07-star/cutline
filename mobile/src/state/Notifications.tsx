import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState as RNAppState, Platform } from 'react-native';
import { notificationTarget, UNREAD_POLL_MS } from '@/lib/notifications';
import { configureForegroundHandler } from '@/lib/push';
import { api } from '@/services';
import { pushPreference } from '@/services/pushTokens';
import type { AppNotification } from '@/types/models';
import { useAppState } from './AppState';
import { useSession } from './Session';

/**
 * Unread notification count (polled on focus, every minute and after mutations),
 * silent push re-registration after sign-in, and routing for tapped pushes.
 */
interface NotificationsValue {
  unread: number;
  refreshUnread(): void;
}

const Ctx = createContext<NotificationsValue>({ unread: 0, refreshUnread: () => undefined });

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { status, role, user } = useSession();
  const { dataVersion } = useAppState();
  const signedIn = status === 'signedIn';
  const [counts, setCounts] = useState<{ user?: string; n: number }>({ n: 0 });
  const [tick, setTick] = useState(0);
  const refreshUnread = useCallback(() => setTick((t) => t + 1), []);

  // Fetch unread count.
  useEffect(() => {
    if (!signedIn || !user) return;
    let active = true;
    api
      .getUnreadCount(role ?? undefined)
      .then((n) => active && setCounts({ user: user.id, n }))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [signedIn, user, role, dataVersion, tick]);

  // Poll while foregrounded; refresh when returning to the app.
  useEffect(() => {
    if (!signedIn) return;
    const timer = setInterval(refreshUnread, UNREAD_POLL_MS);
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && refreshUnread());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [signedIn, refreshUnread]);

  // Re-register this device's push token silently (only if permission was already granted).
  useEffect(() => {
    if (!signedIn || Platform.OS === 'web') return;
    configureForegroundHandler();
    pushPreference.sync(false).catch(() => undefined);
  }, [signedIn, user?.id]);

  // Route tapped push notifications.
  useEffect(() => {
    if (Platform.OS === 'web' || !role) return;
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      const data = res.notification.request.content.data as Partial<{ type: AppNotification['type']; bookingId: string; barberId: string; conversationId: string }>;
      if (!data?.type) return;
      const target = notificationTarget({ type: data.type, bookingId: data.bookingId, barberId: data.barberId, conversationId: data.conversationId }, role);
      refreshUnread();
      if (target) router.push(target);
    });
    return () => sub.remove();
  }, [role, refreshUnread]);

  const unread = signedIn && counts.user === user?.id ? counts.n : 0;
  const value = useMemo(() => ({ unread, refreshUnread }), [unread, refreshUnread]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useNotifications = () => useContext(Ctx);
