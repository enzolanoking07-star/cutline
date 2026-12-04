import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { AuthForm, CodeField, FormMessage } from '@/components/auth';
import { AppText, Button } from '@/components/ui';
import { useFinishSignIn } from '@/hooks/useFinishSignIn';
import { validateCode } from '@/lib/validation';
import { auth, AuthError } from '@/services/auth';

const RESEND_SECONDS = 60;

export default function VerifyEmail() {
  const { email = '', redirect } = useLocalSearchParams<{ email?: string; redirect?: string }>();
  const finish = useFinishSignIn(redirect);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [info, setInfo] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const submit = async () => {
    const err = validateCode(code);
    if (err) return setError(err);
    setError(undefined);
    setBusy(true);
    try {
      await finish(await auth.verifyEmail(email, code));
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Något gick fel. Försök igen.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(undefined);
    try {
      await auth.resendVerification(email);
      setInfo('En ny kod är på väg.');
      setWait(RESEND_SECONDS);
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Kunde inte skicka en ny kod.');
    }
  };

  return (
    <AuthForm
      title="Kolla din e-post"
      subtitle={`Vi har skickat en sexsiffrig kod till ${email}. Ange den för att verifiera ditt konto.`}
      footer={
        <Pressable onPress={resend} disabled={wait > 0} accessibilityRole="button">
          <AppText color={wait > 0 ? 'textMuted' : 'textSecondary'}>{wait > 0 ? `Skicka igen om ${wait} s` : 'Skicka koden igen'}</AppText>
        </Pressable>
      }
    >
      {error && <FormMessage>{error}</FormMessage>}
      {info && !error && <FormMessage tone="info">{info}</FormMessage>}
      {auth.demoCode && <FormMessage tone="info">Demoläge: koden är {auth.demoCode}</FormMessage>}
      <CodeField value={code} onChange={setCode} />
      <Button title="Verifiera" onPress={submit} loading={busy} size="lg" />
    </AuthForm>
  );
}
