import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { homeForRole } from '@/components/navigation/roleHome';
import { tabIcon, tabScreenOptions } from '@/components/navigation/tabOptions';
import { useAppState } from '@/state/AppState';


export default function CustomerTabs() {
  const { role } = useAppState();
  // Client-side guard for navigation only; data access is enforced by RLS on the server.
  if (role !== 'customer') return <Redirect href={homeForRole(role)} />;
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="home" options={{ title: 'Home', tabBarIcon: tabIcon('home-outline') }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore', tabBarIcon: tabIcon('compass-outline') }} />
      <Tabs.Screen name="bookings" options={{ title: 'Bookings', tabBarIcon: tabIcon('calendar-outline') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: tabIcon('person-outline') }} />
    </Tabs>
  );
}
