import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SignInPrompt } from '@/components/auth';
import { AppText, Avatar, Button, EmptyState, PressableScale } from '@/components/ui';
import { CHAT_MESSAGE_MAX, CHAT_POLL_MS, mergeMessages, messageTime, validateChatText } from '@/lib/chat';
import { confirm, notify } from '@/lib/confirm';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { useNotifications } from '@/state/Notifications';
import { useSession } from '@/state/Session';
import { colors, radius, screenPadding, spacing } from '@/theme';
import type { ChatMessage, Conversation } from '@/types/models';

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { status } = useSession();
  if (status === 'loading') return <Centered><ActivityIndicator color={colors.text} /></Centered>;
  if (status !== 'signedIn') {
    return <SignInPrompt title="Meddelanden" message="Logga in för att läsa och svara på meddelanden." redirect={`/chat/${id}`} />;
  }
  return <Chat id={id} />;
}

function Chat({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const { invalidate } = useAppState();
  const { refreshUnread } = useNotifications();
  const [conv, setConv] = useState<Conversation | null>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadError, setLoadError] = useState<string>();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lastUnread = useRef(-1);

  const load = useCallback(async () => {
    try {
      const c = await api.getConversation(id);
      setConv(c ?? null);
      if (!c) return;
      const list = await api.getMessages(id);
      setMessages((cur) => mergeMessages(cur, list));
      setLoadError(undefined);
      const unread = list.filter((m) => !m.mine && !m.readAt).length;
      if (unread > 0 && unread !== lastUnread.current) {
        await api.markConversationRead(id).catch(() => undefined);
        refreshUnread();
      }
      lastUnread.current = unread;
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [id, refreshUnread]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, CHAT_POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  async function send() {
    if (!conv) return;
    const problem = validateChatText(text, CHAT_MESSAGE_MAX);
    if (problem) return notify(problem);
    setSending(true);
    try {
      const m = await api.sendMessage(conv.id, text);
      setMessages((cur) => mergeMessages(cur, [m]));
      setText('');
    } catch (e) {
      notify('Meddelandet skickades inte', (e as Error).message);
      load();
    } finally {
      setSending(false);
    }
  }

  async function respond(accept: boolean) {
    if (!conv) return;
    if (!accept) {
      const closing = conv.status === 'accepted';
      const ok = await confirm(
        closing ? 'Stäng chatten?' : 'Neka förfrågan?',
        closing
          ? `${conv.otherName} kan inte skriva mer. Du kan öppna chatten igen senare.`
          : `${conv.otherName} får veta att du inte kan chatta just nu, men kan fortfarande boka en tid.`,
        closing ? 'Stäng' : 'Neka',
        true,
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      setConv(await api.respondToChat(conv.id, accept));
      invalidate();
    } catch (e) {
      notify('Något gick fel', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function report(m: ChatMessage) {
    if (m.mine || !conv) return;
    const ok = await confirm('Anmäl meddelandet?', 'Vi granskar meddelanden som bryter mot reglerna.', 'Anmäl');
    if (ok) router.push({ pathname: '/report', params: { targetType: 'message', targetId: m.id, subject: `Meddelande från ${conv.otherName}` } });
  }

  if (conv === undefined && !loadError) return <Centered><ActivityIndicator color={colors.text} /></Centered>;
  if (!conv) {
    return (
      <Centered>
        <Stack.Screen options={{ title: '' }} />
        <EmptyState
          icon="chatbubbles-outline"
          title={loadError ? 'Kunde inte hämta chatten' : 'Chatten hittades inte'}
          message={loadError}
          actionLabel={loadError ? 'Försök igen' : 'Till meddelanden'}
          onAction={loadError ? load : () => router.replace('/messages')}
        />
      </Centered>
    );
  }

  const isBarber = conv.mySide === 'barber';
  const open = conv.status === 'accepted';
  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen
        options={{
          title: conv.otherName,
          headerRight:
            isBarber && open
              ? () => (
                  <PressableScale onPress={() => respond(false)} accessibilityLabel="Stäng chatten" style={{ paddingHorizontal: spacing.sm }}>
                    <AppText variant="caption" style={{ fontWeight: '600' }}>
                      Stäng chatten
                    </AppText>
                  </PressableScale>
                )
              : !isBarber
                ? () => (
                    <PressableScale
                      onPress={() => router.push({ pathname: '/barber/[id]', params: { id: conv.barberId } })}
                      accessibilityLabel="Visa frisörens profil"
                      style={{ paddingHorizontal: spacing.sm }}
                    >
                      <Avatar uri={conv.otherAvatarUrl || undefined} name={conv.otherName} size={32} />
                    </PressableScale>
                  )
                : undefined,
        }}
      />
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        keyboardShouldPersistTaps="handled"
      >
        {conv.status === 'pending' && !isBarber && (
          <Notice icon="time-outline" text={`Din förfrågan är skickad. När ${conv.otherName} godkänner den kan ni skriva till varandra.`} />
        )}
        {messages.map((m) => (
          <PressableScale key={m.id} onLongPress={() => report(m)} disabled={m.mine} dimWhenDisabled={false} accessibilityLabel={`${m.mine ? 'Du' : conv.otherName}: ${m.body}`}>
            <View style={[styles.bubble, m.mine ? styles.mine : styles.theirs]}>
              <AppText color={m.mine ? 'textInverse' : 'text'} selectable>
                {m.body}
              </AppText>
              <AppText variant="caption" color={m.mine ? 'textInverse' : 'textMuted'} style={{ opacity: 0.7, alignSelf: 'flex-end', fontSize: 11 }}>
                {messageTime(m.createdAt)}
              </AppText>
            </View>
          </PressableScale>
        ))}
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.sm }]}>
        {open ? (
          <View style={styles.inputRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Skriv ett meddelande"
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={CHAT_MESSAGE_MAX}
              style={styles.input}
              accessibilityLabel="Meddelande"
            />
            <PressableScale onPress={send} disabled={sending || !text.trim()} accessibilityLabel="Skicka" style={[styles.send, (!text.trim() || sending) && { opacity: 0.4 }]}>
              {sending ? <ActivityIndicator color={colors.textInverse} /> : <Ionicons name="arrow-up" size={20} color={colors.textInverse} />}
            </PressableScale>
          </View>
        ) : conv.status === 'pending' && isBarber ? (
          <View style={{ gap: spacing.md }}>
            <AppText variant="caption" color="textSecondary" align="center">
              {conv.otherName} vill chatta med dig. Vill du godkänna?
            </AppText>
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <Button title="Neka" variant="ghost" onPress={() => respond(false)} disabled={busy} style={{ flex: 1 }} />
              <Button title="Godkänn" onPress={() => respond(true)} loading={busy} style={{ flex: 1 }} />
            </View>
          </View>
        ) : conv.status === 'pending' ? (
          <AppText variant="caption" color="textSecondary" align="center">
            Väntar på svar från {conv.otherName}.
          </AppText>
        ) : isBarber ? (
          <View style={{ gap: spacing.md }}>
            <AppText variant="caption" color="textSecondary" align="center">
              Chatten är stängd. {conv.otherName} kan inte skriva till dig.
            </AppText>
            <Button title="Öppna chatten igen" variant="secondary" onPress={() => respond(true)} loading={busy} />
          </View>
        ) : (
          <View style={{ gap: spacing.md }}>
            <AppText variant="caption" color="textSecondary" align="center">
              {conv.otherName} kan inte chatta just nu. Du kan fortfarande boka en tid.
            </AppText>
            <Button title="Boka tid" onPress={() => router.push({ pathname: '/book/[barberId]', params: { barberId: conv.barberId } })} />
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Notice({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.notice}>
      <Ionicons name={icon} size={18} color={colors.accent} />
      <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
        {text}
      </AppText>
    </View>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <View style={[styles.root, { justifyContent: 'center', padding: screenPadding }]}>{children}</View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  list: { padding: screenPadding, gap: spacing.sm, flexGrow: 1, justifyContent: 'flex-end' },
  bubble: { maxWidth: '82%', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.lg, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.text, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surfaceRaised, borderBottomLeftRadius: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  notice: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md },
  bottom: { paddingHorizontal: screenPadding, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.background },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: {
    flex: 1, minHeight: 44, maxHeight: 140, color: colors.text, fontSize: 15, paddingHorizontal: spacing.md, paddingTop: 12, paddingBottom: 12,
    borderRadius: 22, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
});
