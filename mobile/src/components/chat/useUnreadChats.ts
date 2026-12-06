import { useEffect, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { INBOX_POLL_MS, totalUnread } from '@/lib/chat';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';

/** Unread chat messages plus open requests to answer, for the tab badge. */
export function useUnreadChats(): number {
  const { status, user } = useSession();
  const { dataVersion } = useAppState();
  const [count, setCount] = useState<{ user?: string; n: number }>({ n: 0 });
  const [tick, setTick] = useState(0);
  const signedIn = status === 'signedIn';

  useEffect(() => {
    if (!signedIn || !user) return;
    let active = true;
    api
      .getConversations()
      .then((list) => {
        const requests = list.filter((c) => c.status === 'pending' && c.mySide === 'barber').length;
        const unreadOpen = totalUnread(list.filter((c) => c.status === 'accepted'));
        if (active) setCount({ user: user.id, n: requests + unreadOpen });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [signedIn, user, dataVersion, tick]);

  useEffect(() => {
    if (!signedIn) return;
    const timer = setInterval(() => setTick((t) => t + 1), INBOX_POLL_MS);
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && setTick((t) => t + 1));
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [signedIn]);

  return signedIn && count.user === user?.id ? count.n : 0;
}
