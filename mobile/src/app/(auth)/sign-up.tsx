import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AuthForm, FormMessage } from '@/components/auth';
import { AppText, Button, Segmented, TextField } from '@/components/ui';
import { openLegal } from '@/components/account/LegalRows';
import { useFinishSignIn } from '@/hooks/useFinishSignIn';
import { validateEmail, validateFullName, validatePassword } from '@/lib/validation';
import { auth, AuthError, SignUpRole } from '@/services/auth';
import { colors, spacing } from '@/theme';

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
      setError(e instanceof AuthError ? e.message : 'Något gick fel. Försök igen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthForm
      title="Skapa konto"
      subtitle={role === 'barber' ? 'Bli bokad av kunder i närheten. Din profil granskas innan den publiceras.' : 'Boka frisörer nära dig på några sekunder.'}
      footer={
        <>
          <Pressable onPress={() => router.replace({ pathname: '/sign-in', params: { redirect: params.redirect } })} accessibilityRole="link">
            <AppText color="textSecondary">
              Har du redan ett konto? <AppText style={{ fontWeight: '600' }}>Logga in</AppText>
            </AppText>
          </Pressable>
          <AppText variant="caption" color="textMuted" align="center">
            Genom att skapa ett konto godkänner du{' '}
            <AppText variant="caption" style={link} onPress={() => openLegal('terms')} accessibilityRole="link">
              användarvillkoren
            </AppText>{' '}
            och har tagit del av{' '}
            <AppText variant="caption" style={link} onPress={() => openLegal('privacy')} accessibilityRole="link">
              integritetspolicyn
            </AppText>
            . Frisörer godkänner även{' '}
            <AppText variant="caption" style={link} onPress={() => openLegal('barberTerms')} accessibilityRole="link">
              villkoren för frisörer
            </AppText>
            .
          </AppText>
        </>
      }
    >
      <View style={{ gap: spacing.sm }}>
        <AppText variant="label" color="textSecondary">
          Jag är
        </AppText>
        <Segmented
          options={[
            { key: 'customer', label: 'Kund' },
            { key: 'barber', label: 'Frisör' },
          ]}
          value={role}
          onChange={setRole}
        />
      </View>
      {error && <FormMessage>{error}</FormMessage>}
      <TextField label="För- och efternamn" value={fullName} onChangeText={setFullName} error={errors.fullName} autoComplete="name" textContentType="name" placeholder="För- och efternamn" />
      <TextField label="E-post" value={email} onChangeText={setEmail} error={errors.email} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" placeholder="namn@exempel.se" />
      <TextField label="Lösenord" value={password} onChangeText={setPassword} error={errors.password} hint="Minst 8 tecken, bokstäver och siffror" secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder="Välj ett lösenord" />
      <Button title="Skapa konto" onPress={submit} loading={busy} size="lg" />
    </AuthForm>
  );
}

const link = { color: colors.textSecondary, textDecorationLine: 'underline' } as const;
