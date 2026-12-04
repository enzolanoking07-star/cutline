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
      setError(e instanceof AuthError ? e.message : 'Något gick fel. Försök igen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthForm title="Nytt lösenord" subtitle={`Om det finns ett konto för ${email} har vi skickat en sexsiffrig kod dit.`}>
      {error && <FormMessage>{error}</FormMessage>}
      {auth.demoCode && <FormMessage tone="info">Demoläge: koden är {auth.demoCode}</FormMessage>}
      <CodeField value={code} onChange={setCode} error={errors.code} />
      <TextField label="Nytt lösenord" value={password} onChangeText={setPassword} error={errors.password} hint="Minst 8 tecken, bokstäver och siffror" secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <Button title="Spara och logga in" onPress={submit} loading={busy} size="lg" />
    </AuthForm>
  );
}
