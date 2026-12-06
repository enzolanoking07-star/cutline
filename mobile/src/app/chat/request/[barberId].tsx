import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SignInPrompt } from '@/components/auth';
import { AppText, Avatar, Button, EmptyState, Screen, TextField } from '@/components/ui';
import { CHAT_REQUEST_MAX, validateChatText } from '@/lib/chat';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, spacing } from '@/theme';

/** Customer: ask a barber to chat, with a first message. */
export default function ChatRequestScreen() {
  const { barberId } = useLocalSearchParams<{ barberId: string }>();
  const { status, role } = useSession();
  if (status === 'loading') return null;
  if (status !== 'signedIn') {
    return (
      <SignInPrompt
        title="Chatta med frisören"
        message="Logga in för att skicka en chattförfrågan."
        redirect={`/chat/request/${barberId}`}
      />
    );
  }
  if (role !== 'customer') {
    return (
      <Screen edges={[]} scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <EmptyState icon="chatbubbles-outline" title="Bara för kunder" message="Chattförfrågningar skickas från ett kundkonto." actionLabel="Tillbaka" onAction={() => router.back()} />
      </Screen>
    );
  }
  return <RequestForm barberId={barberId} />;
}

function RequestForm({ barberId }: { barberId: string }) {
  const { invalidate } = useAppState();
  const { data, loading } = useAsync(
    () => Promise.all([api.getBarber(barberId), api.getConversations()]),
    [barberId],
  );
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (loading || !data) {
    return (
      <Screen edges={[]} scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <ActivityIndicator color={colors.text} />
      </Screen>
    );
  }
  const [barber, conversations] = data;
  if (!barber) {
    return (
      <Screen edges={[]} scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <EmptyState icon="person-outline" title="Frisören hittades inte" actionLabel="Tillbaka" onAction={() => router.back()} />
      </Screen>
    );
  }
  const existing = conversations.find((c) => c.barberId === barberId);
  if (existing) {
    const copy =
      existing.status === 'accepted'
        ? { title: 'Ni har redan en chatt', message: 'Fortsätt där ni slutade.' }
        : existing.status === 'pending'
          ? { title: 'Förfrågan är skickad', message: `Du får en notis när ${barber.displayName} har svarat.` }
          : { title: 'Frisören kan inte chatta just nu', message: 'Du kan fortfarande boka en tid.' };
    return (
      <Screen edges={[]} scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <EmptyState
          icon="chatbubbles-outline"
          title={copy.title}
          message={copy.message}
          actionLabel="Öppna chatten"
          onAction={() => router.replace({ pathname: '/chat/[id]', params: { id: existing.id } })}
        />
      </Screen>
    );
  }

  async function send() {
    const problem = validateChatText(text, CHAT_REQUEST_MAX);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const c = await api.requestChat(barberId, text);
      invalidate();
      router.replace({ pathname: '/chat/[id]', params: { id: c.id } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={[]} footer={<View style={{ padding: spacing.lg }}><Button title="Skicka förfrågan" onPress={send} loading={busy} fullWidth /></View>}>
      <View style={{ alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl, marginBottom: spacing.xl }}>
        <Avatar uri={barber.avatarUrl || undefined} name={barber.displayName} size={72} />
        <AppText variant="heading">{barber.displayName}</AppText>
        <AppText variant="caption" color="textSecondary" align="center">
          Skriv vad du undrar. {barber.displayName} får din förfrågan och väljer om ni ska chatta. Du får en notis när du har fått svar.
        </AppText>
      </View>
      <TextField
        label="Ditt meddelande"
        value={text}
        onChangeText={(t) => {
          setText(t);
          if (error) setError(undefined);
        }}
        placeholder="Hej! Jag undrar om …"
        multiline
        maxLength={CHAT_REQUEST_MAX}
        error={error}
        hint={`${text.trim().length}/${CHAT_REQUEST_MAX}`}
        style={{ minHeight: 120, textAlignVertical: 'top' }}
      />
    </Screen>
  );
}
