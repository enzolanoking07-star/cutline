import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AuthForm, FormMessage } from '@/components/auth';
import { AppText, Button, Segmented, TextField } from '@/components/ui';
import { useFinishSignIn } from '@/hooks/useFinishSignIn';
import { validateEmail, validateFullName, validatePassword } from '@/lib/validation';
import { auth, AuthError, SignUpRole } from '@/services/auth';
import { spacing } from '@/theme';

type Field = 'fullName' | 'email' | 'password';

export default function SignUp() {
  const params = useLocalSearchParams<{ role?: string; redirect?: string }>();
  const finish = useFinishSignIn(params.redirect);
  const [role, setRole] = useState<SignUpRole>(params.role === 'barber' ? 'barber' : 'customer');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next = { fullName: validateFullName(fullName), email: validateEmail(email), password: validatePassword(password) };
    setErrors(next);
    if (next.fullName || next.email || next.password) return;
    setError(undefined);
    setBusy(true);
    try {
      const user = await auth.signUp({ email, password, fullName, role });
      if (user) await finish(user);
      else router.push({ pathname: '/verify', params: { email: email.trim(), redirect: params.redirect } });
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthForm
      title="Create account"
      subtitle={role === 'barber' ? 'Get booked by customers near you. Your profile is reviewed before it goes live.' : 'Book barbers near you in seconds.'}
      footer={
        <>
          <Pressable onPress={() => router.replace({ pathname: '/sign-in', params: { redirect: params.redirect } })} accessibilityRole="link">
            <AppText color="textSecondary">
              Already have an account? <AppText style={{ fontWeight: '600' }}>Sign in</AppText>
            </AppText>
          </Pressable>
          <AppText variant="caption" color="textMuted" align="center">
            By creating an account you agree to the Terms and Privacy Policy.
          </AppText>
        </>
      }
    >
      <View style={{ gap: spacing.sm }}>
        <AppText variant="label" color="textSecondary">
          I am a
        </AppText>
        <Segmented
          options={[
            { key: 'customer', label: 'Customer' },
            { key: 'barber', label: 'Barber' },
          ]}
          value={role}
          onChange={setRole}
        />
      </View>
      {error && <FormMessage>{error}</FormMessage>}
      <TextField label="Full name" value={fullName} onChangeText={setFullName} error={errors.fullName} autoComplete="name" textContentType="name" placeholder="First and last name" />
      <TextField label="Email" value={email} onChangeText={setEmail} error={errors.email} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" placeholder="you@example.com" />
      <TextField label="Password" value={password} onChangeText={setPassword} error={errors.password} hint="At least 8 characters, letters and numbers" secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder="Create a password" />
      <Button title="Create account" onPress={submit} loading={busy} size="lg" />
    </AuthForm>
  );
}
