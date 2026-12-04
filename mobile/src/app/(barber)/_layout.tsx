import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { homeForRole } from '@/components/navigation/roleHome';
import { tabIcon, tabScreenOptions } from '@/components/navigation/tabOptions';
import { LoadingScreen, SessionError } from '@/components/auth';
import { useSession } from '@/state/Session';


export default function BarberTabs() {
  const session = useSession();
  if (session.status === 'loading') return <LoadingScreen />;
  if (session.status === 'signedIn' && !session.context) return <SessionError />;
  if (session.role !== 'barber') return <Redirect href={session.role ? homeForRole(session.role, session.context) : '/sign-in'} />;
  if (!session.barberId) return <Redirect href="/barber-onboarding" />;
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="dashboard" options={{ title: 'Dashboard', tabBarIcon: tabIcon('grid-outline') }} />
      <Tabs.Screen name="schedule" options={{ title: 'Bookings', tabBarIcon: tabIcon('calendar-outline') }} />
      <Tabs.Screen name="manage" options={{ title: 'My profile', tabBarIcon: tabIcon('person-circle-outline') }} />
    </Tabs>
  );
}
