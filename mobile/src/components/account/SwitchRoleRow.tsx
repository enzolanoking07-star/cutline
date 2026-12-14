import { router } from 'expo-router';
import { useState } from 'react';
import { ListRow } from '@/components/ui';
import { homeForRole } from '@/components/navigation/roleHome';
import { confirm, notify } from '@/lib/confirm';
import { api, DataSourceError } from '@/services';
import { useSession } from '@/state/Session';

const COPY = {
  barber: {
    label: 'Byt till frisörkonto',
    title: 'Bli frisör?',
    message: 'Du får skapa en frisörprofil som granskas innan den syns för kunder. Du kan byta tillbaka senare.',
    confirm: 'Bli frisör',
  },
  customer: {
    label: 'Byt till kundkonto',
    title: 'Byt till kundkonto?',
    message: 'Din frisörprofil döljs för kunder. Om du byter tillbaka senare granskas den igen innan den syns.',
    confirm: 'Byt till kund',
  },
} as const;

/** Lets a customer become a barber and back. The server checks upcoming bookings and keeps admin suspensions. */
export function useSwitchRole(to: 'customer' | 'barber') {
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const c = COPY[to];

  const run = async () => {
    if (busy || !(await confirm(c.title, c.message, c.confirm))) return;
    setBusy(true);
    try {
      await api.switchMyRole(to);
      const ctx = await session.refresh();
      router.replace(homeForRole(ctx?.role ?? to, ctx));
    } catch (e) {
      notify('Det gick inte att byta', e instanceof DataSourceError ? e.message : 'Något gick fel. Försök igen.');
    } finally {
      setBusy(false);
    }
  };

  return { run, busy, label: busy ? 'Byter…' : c.label };
}

export function SwitchRoleRow({ to, last }: { to: 'customer' | 'barber'; last?: boolean }) {
  const { run, label } = useSwitchRole(to);
  return <ListRow icon="swap-horizontal-outline" label={label} onPress={run} last={last} />;
}
