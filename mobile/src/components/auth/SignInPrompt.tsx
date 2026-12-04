import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { EmptyState, Button, Screen } from '@/components/ui';
import { spacing } from '@/theme';

/** Shown to guests on screens that need an account. */
export function SignInPrompt({ title, message, redirect }: { title: string; message: string; redirect: string }) {
  return (
    <Screen scroll={false} contentStyle={styles.center}>
      <EmptyState icon="person-circle-outline" title={title} message={message} />
      <View style={{ gap: spacing.md, alignSelf: 'stretch' }}>
        <Button title="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { redirect } })} />
        <Button title="Create account" variant="ghost" onPress={() => router.push({ pathname: '/sign-up', params: { redirect } })} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ center: { justifyContent: 'center', paddingBottom: spacing.huge } });
