import { StyleSheet, View } from 'react-native';
import { Button, EmptyState, Screen } from '@/components/ui';
import { useSession } from '@/state/Session';
import { spacing } from '@/theme';

/** Signed in, but the account context could not be loaded (offline, deleted profile). */
export function SessionError() {
  const { error, refresh, signOut } = useSession();
  return (
    <Screen scroll={false} contentStyle={styles.center}>
      <EmptyState icon="cloud-offline-outline" title="Something went wrong" message={error ?? undefined} />
      <View style={{ gap: spacing.md }}>
        <Button title="Try again" onPress={() => refresh()} />
        <Button title="Sign out" variant="ghost" onPress={() => signOut()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ center: { justifyContent: 'center' } });
