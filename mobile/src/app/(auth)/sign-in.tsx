import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AuthForm, FormMessage } from '@/components/auth';
import { AppText, Button, TextField } from '@/components/ui';
import { useFinishSignIn } from '@/hooks/useFinishSignIn';
import { validateEmail } from '@/lib/validation';
import { auth, AuthError } from '@/services/auth';
import { dataSourceName } from '@/services';
import { spacing } from '@/theme';

export default function SignIn() {
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const finish = useFinishSignIn(redirect);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const emailErr = validateEmail(email);
    if (emailErr || !password) return setError(emailErr ?? 'Enter your password');
    setError(undefined);
    setBusy(true);
    try {
      await finish(await auth.signIn(email, password));
    } catch (e) {
      if (e instanceof AuthError && e.code === 'email_not_verified') {
        await auth.resendVerification(email).catch(() => undefined);
        router.push({ pathname: '/verify', params: { email: email.trim(), redirect } });
      } else {
        setError(e instanceof AuthError ? e.message : 'Something went wrong. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthForm
      title="Welcome back"
      subtitle="Sign in to book and manage your appointments."
      footer={
        <>
          <Pressable onPress={() => router.replace({ pathname: '/sign-up', params: { redirect } })} accessibilityRole="link">
            <AppText color="textSecondary">
              New to Cutline? <AppText style={{ fontWeight: '600' }}>Create an account</AppText>
            </AppText>
          </Pressable>
          {dataSourceName === 'mock' && (
            <AppText variant="caption" color="textMuted" align="center">
              Demo accounts (password demo1234):{'\n'}oskar.holm@example.com · adam@example.com · admin@example.com
            </AppText>
          )}
        </>
      }
    >
      {error && <FormMessage>{error}</FormMessage>}
      <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" placeholder="you@example.com" />
      <View style={{ gap: spacing.sm }}>
        <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} placeholder="Your password" />
        <Pressable onPress={() => router.push({ pathname: '/forgot-password', params: { email: email.trim() } })} accessibilityRole="link" style={{ alignSelf: 'flex-end' }}>
          <AppText variant="caption" color="textSecondary">
            Forgot password?
          </AppText>
        </Pressable>
      </View>
      <Button title="Sign in" onPress={submit} loading={busy} size="lg" />
    </AuthForm>
  );
}
