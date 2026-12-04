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
      setError(e instanceof AuthError ? e.message : 'Något gick fel. Försök igen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthForm title="Återställ lösenord" subtitle="Ange din e-post så skickar vi en sexsiffrig kod.">
      {error && <FormMessage>{error}</FormMessage>}
      <TextField label="E-post" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" placeholder="you@example.com" onSubmitEditing={submit} />
      <Button title="Skicka kod" onPress={submit} loading={busy} size="lg" />
    </AuthForm>
  );
}
