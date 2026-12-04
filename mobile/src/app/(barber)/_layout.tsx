import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { homeForRole } from '@/components/navigation/roleHome';
import { tabIcon, tabScreenOptions } from '@/components/navigation/tabOptions';
import { useAppState } from '@/state/AppState';


export default function BarberTabs() {
  const { role } = useAppState();
  if (role !== 'barber') return <Redirect href={homeForRole(role)} />;
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="dashboard" options={{ title: 'Dashboard', tabBarIcon: tabIcon('grid-outline') }} />
      <Tabs.Screen name="schedule" options={{ title: 'Bookings', tabBarIcon: tabIcon('calendar-outline') }} />
      <Tabs.Screen name="manage" options={{ title: 'My profile', tabBarIcon: tabIcon('person-circle-outline') }} />
    </Tabs>
  );
}
