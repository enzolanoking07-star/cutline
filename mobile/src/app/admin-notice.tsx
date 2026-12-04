import { Redirect } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { LoadingScreen } from '@/components/auth';
import { homeForRole } from '@/components/navigation/roleHome';
import { Button, EmptyState, Screen } from '@/components/ui';
import { useSession } from '@/state/Session';
import { spacing } from '@/theme';

/** Admins work in the web dashboard (Phase 10); the mobile app has no admin area. */
export default function AdminNotice() {
  const session = useSession();
  if (session.status === 'loading') return <LoadingScreen />;
  if (session.role !== 'admin') return <Redirect href={homeForRole(session.role, session.context)} />;
  return (
    <Screen scroll={false} contentStyle={styles.center} edges={['top', 'bottom']}>
      <EmptyState
        icon="shield-checkmark-outline"
        title="Admin account"
        message="Administration is done in the Cutline admin dashboard on the web. Admin tools are not available in the mobile app."
      />
      <View style={{ gap: spacing.md }}>
        <Button title="Sign out" variant="ghost" onPress={() => session.signOut()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ center: { justifyContent: 'center' } });
