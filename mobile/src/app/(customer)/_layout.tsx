import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { homeForRole } from '@/components/navigation/roleHome';
import { tabIcon, tabScreenOptions } from '@/components/navigation/tabOptions';
import { LoadingScreen, SessionError } from '@/components/auth';
import { useUnreadChats } from '@/components/chat/useUnreadChats';
import { useSession } from '@/state/Session';


export default function CustomerTabs() {
  const session = useSession();
  const chats = useUnreadChats();
  // Guests may browse; tabs that need an account show a sign-in prompt.
  // Client-side guards are for navigation only; data access is enforced by RLS on the server.
  if (session.status === 'loading') return <LoadingScreen />;
  if (session.status === 'signedIn' && !session.context) return <SessionError />;
  if (session.role && session.role !== 'customer') return <Redirect href={homeForRole(session.role, session.context)} />;
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="home" options={{ title: 'Hem', tabBarIcon: tabIcon('home-outline') }} />
      <Tabs.Screen name="explore" options={{ title: 'Utforska', tabBarIcon: tabIcon('compass-outline') }} />
      <Tabs.Screen name="bookings" options={{ title: 'Bokningar', tabBarIcon: tabIcon('calendar-outline') }} />
      <Tabs.Screen name="messages" options={{ title: 'Meddelanden', tabBarIcon: tabIcon('chatbubbles-outline'), tabBarBadge: chats > 0 ? (chats > 9 ? '9+' : chats) : undefined }} />
      <Tabs.Screen name="profile" options={{ title: 'Profil', tabBarIcon: tabIcon('person-outline') }} />
    </Tabs>
  );
}
