import { router, Stack } from 'expo-router';
import { View } from 'react-native';
import { EmptyState } from '@/components/ui';
import { colors } from '@/theme';

/** Shown for any address that does not match a page. */
export default function NotFound() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: 'Sidan finns inte' }} />
      <EmptyState
        icon="compass-outline"
        title="Sidan finns inte"
        message="Länken kan vara fel eller så har sidan tagits bort."
        actionLabel="Till startsidan"
        onAction={() => router.replace('/home')}
      />
    </View>
  );
}
