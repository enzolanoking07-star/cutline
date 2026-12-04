import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AuthForm, FormMessage } from '@/components/auth';
import { Button, TextField } from '@/components/ui';
import { validateEmail } from '@/lib/validation';
import { auth, AuthError } from '@/services/auth';

export default function ForgotPassword() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const err = validateEmail(email);
    if (err) return setError(err);
    setError(undefined);
    setBusy(true);
    try {
      await auth.requestPasswordReset(email);
      router.push({ pathname: '/reset-password', params: { email: email.trim() } });
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthForm title="Reset password" subtitle="Enter your email and we'll send you a 6-digit code.">
      {error && <FormMessage>{error}</FormMessage>}
      <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" placeholder="you@example.com" onSubmitEditing={submit} />
      <Button title="Send code" onPress={submit} loading={busy} size="lg" />
    </AuthForm>
  );
}
