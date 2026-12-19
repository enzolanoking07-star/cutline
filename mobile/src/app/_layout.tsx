import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { WebFrame } from '@/components/navigation/WebFrame';
import { DialogHost } from '@/components/ui/DialogHost';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppStateProvider } from '@/state/AppState';
import { LocationProvider } from '@/state/Location';
import { NotificationsProvider } from '@/state/Notifications';
import { SessionProvider, useSession } from '@/state/Session';
import { colors } from '@/theme';

// Keep the native splash up until we know whether someone is signed in, so the first screen does not flash.
SplashScreen.preventAutoHideAsync().catch(() => {});

function HideSplashWhenReady() {
  const { status } = useSession();
  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync().catch(() => {});
  }, [status]);
  // Never keep the splash longer than a few seconds, even if the session check hangs.
  useEffect(() => {
    const t = setTimeout(() => SplashScreen.hideAsync().catch(() => {}), 4000);
    return () => clearTimeout(t);
  }, []);
  return null;
}

const navTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.background, card: colors.background, text: colors.text, border: colors.border, primary: colors.text },
};

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
      <HideSplashWhenReady />
      <AppStateProvider>
      <NotificationsProvider>
      <LocationProvider>
        <ThemeProvider value={navTheme}>
          <StatusBar style="light" />
          <WebFrame>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
              headerStyle: { backgroundColor: colors.background },
              headerTintColor: colors.text,
              headerShadowVisible: false,
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="index" options={{ animation: 'fade' }} />
            <Stack.Screen name="(customer)" options={{ animation: 'fade' }} />
            <Stack.Screen name="(barber)" options={{ animation: 'fade' }} />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="barber-onboarding" options={{ headerShown: true, title: '', headerBackVisible: false, headerLeft: () => null, gestureEnabled: false }} />
            <Stack.Screen name="admin-notice" options={{ animation: 'fade' }} />
            <Stack.Screen name="location" options={{ headerShown: true, title: 'Välj plats', presentation: 'modal', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="notifications" options={{ headerShown: true, title: 'Notiser', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="review/[bookingId]" options={{ headerShown: true, title: 'Lämna en recension', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="my-reviews" options={{ headerShown: true, title: 'Recensioner', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="report" options={{ headerShown: true, title: 'Anmäl', presentation: 'modal', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="verify" options={{ animation: 'fade' }} />
            <Stack.Screen name="barber/[id]" />
            <Stack.Screen name="chat/[id]" options={{ headerShown: true, title: '', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="chat/request/[barberId]" options={{ headerShown: true, title: 'Chatta med frisören', presentation: 'modal', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="book/[barberId]" options={{ headerShown: true, title: 'Boka tid', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="requests/index" options={{ headerShown: true, title: 'Mina förfrågningar', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="requests/new" options={{ headerShown: true, title: 'Ny förfrågan', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="settings/photos" options={{ headerShown: true, title: 'Bilder', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="settings/about" options={{ headerShown: true, title: 'Om dig', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="settings/services" options={{ headerShown: true, title: 'Tjänster och priser', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="settings/hours" options={{ headerShown: true, title: 'Arbetstider', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="settings/place" options={{ headerShown: true, title: 'Var och vem du klipper', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="settings/alerts" options={{ headerShown: true, title: 'Notiser och recensioner', headerBackTitle: 'Tillbaka' }} />
            <Stack.Screen name="cut-request/[id]" options={{ headerShown: true, title: 'Svara på förfrågan', headerBackTitle: 'Tillbaka' }} />
          </Stack>
          </WebFrame>
          {process.env.EXPO_OS === 'web' && <DialogHost />}
        </ThemeProvider>
      </LocationProvider>
      </NotificationsProvider>
      </AppStateProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
