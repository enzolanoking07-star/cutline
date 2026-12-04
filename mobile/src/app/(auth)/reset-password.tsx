import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AuthForm, CodeField, FormMessage } from '@/components/auth';
import { Button, TextField } from '@/components/ui';
import { useFinishSignIn } from '@/hooks/useFinishSignIn';
import { validateCode, validatePassword } from '@/lib/validation';
import { auth, AuthError } from '@/services/auth';

export default function ResetPassword() {
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const finish = useFinishSignIn(undefined);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ code?: string; password?: string }>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next = { code: validateCode(code), password: validatePassword(password) };
    setErrors(next);
    if (next.code || next.password) return;
    setError(undefined);
    setBusy(true);
    try {
      await finish(await auth.resetPassword(email, code, password));
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthForm title="New password" subtitle={`If an account exists for ${email}, we sent it a 6-digit code.`}>
      {error && <FormMessage>{error}</FormMessage>}
      {auth.demoCode && <FormMessage tone="info">Demo mode: the code is {auth.demoCode}</FormMessage>}
      <CodeField value={code} onChange={setCode} error={errors.code} />
      <TextField label="New password" value={password} onChangeText={setPassword} error={errors.password} hint="At least 8 characters, letters and numbers" secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <Button title="Save and sign in" onPress={submit} loading={busy} size="lg" />
    </AuthForm>
  );
}
