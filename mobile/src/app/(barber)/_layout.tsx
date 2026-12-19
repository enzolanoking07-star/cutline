import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { homeForRole } from '@/components/navigation/roleHome';
import { tabIcon, tabScreenOptions } from '@/components/navigation/tabOptions';
import { LoadingScreen, SessionError } from '@/components/auth';
import { useUnreadChats } from '@/components/chat/useUnreadChats';
import { useSession } from '@/state/Session';


export default function BarberTabs() {
  const session = useSession();
  const chats = useUnreadChats();
  if (session.status === 'loading') return <LoadingScreen />;
  if (session.status === 'signedIn' && !session.context) return <SessionError />;
  if (session.role !== 'barber') return <Redirect href={session.role ? homeForRole(session.role, session.context) : '/sign-in'} />;
  if (!session.barberId) return <Redirect href="/barber-onboarding" />;
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="dashboard" options={{ title: 'Översikt', tabBarIcon: tabIcon('grid-outline') }} />
      <Tabs.Screen name="schedule" options={{ title: 'Bokningar', tabBarIcon: tabIcon('calendar-outline') }} />
      <Tabs.Screen name="requests" options={{ title: 'Jobb', tabBarIcon: tabIcon('megaphone-outline') }} />
      <Tabs.Screen name="messages" options={{ title: 'Meddelanden', tabBarIcon: tabIcon('chatbubbles-outline'), tabBarBadge: chats > 0 ? (chats > 9 ? '9+' : chats) : undefined }} />
      <Tabs.Screen name="manage" options={{ title: 'Min profil', tabBarIcon: tabIcon('person-circle-outline') }} />
    </Tabs>
  );
}
