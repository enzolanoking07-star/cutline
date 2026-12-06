import { useFocusEffect, router } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SignInPrompt } from '@/components/auth';
import { AppText, Avatar, EmptyState, PressableScale, Screen } from '@/components/ui';
import { conversationSubtitle, sortInbox } from '@/lib/chat';
import { timeAgo } from '@/lib/notifications';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, radius, spacing } from '@/theme';
import type { Conversation } from '@/types/models';

/** The "Meddelanden" tab, for customers and barbers. */
export function Inbox() {
  const { status, role } = useSession();
  if (status !== 'signedIn') {
    return (
      <SignInPrompt
        title="Meddelanden"
        message="Logga in för att chatta med frisörer. Du skickar en förfrågan, och frisören väljer om den vill chatta."
        redirect="/messages"
      />
    );
  }
  return <InboxList barber={role === 'barber'} />;
}

function InboxList({ barber }: { barber: boolean }) {
  const { dataVersion } = useAppState();
  const { data, loading, error, reload } = useAsync(() => api.getConversations(), [dataVersion]);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  const list = sortInbox(data ?? []);
  const requests = list.filter((c) => c.status === 'pending' && c.mySide === 'barber');
  const rest = list.filter((c) => !(c.status === 'pending' && c.mySide === 'barber'));

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <AppText variant="title" style={{ marginTop: spacing.lg, marginBottom: spacing.lg }}>
        Meddelanden
      </AppText>
      {loading && !data ? (
        <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
      ) : error && !data ? (
        <EmptyState icon="cloud-offline-outline" title="Kunde inte hämta meddelanden" message={error.message} actionLabel="Försök igen" onAction={reload} />
      ) : !list.length ? (
        <EmptyState
          icon="chatbubbles-outline"
          title="Inga meddelanden än"
          message={
            barber
              ? 'När en kund vill chatta med dig får du en förfrågan här. Du väljer själv om du vill godkänna den.'
              : 'Öppna en frisörs profil och tryck på Chatta för att skicka en förfrågan.'
          }
          actionLabel={barber ? undefined : 'Hitta frisörer'}
          onAction={barber ? undefined : () => router.push('/explore')}
        />
      ) : (
        <View style={{ gap: spacing.xl }}>
          {requests.length > 0 && (
            <View style={{ gap: spacing.sm }}>
              <AppText variant="label" color="textSecondary">
                Förfrågningar ({requests.length})
              </AppText>
              {requests.map((c) => (
                <Row key={c.id} c={c} />
              ))}
            </View>
          )}
          {rest.length > 0 && (
            <View style={{ gap: spacing.sm }}>
              {requests.length > 0 && (
                <AppText variant="label" color="textSecondary">
                  Chattar
                </AppText>
              )}
              {rest.map((c) => (
                <Row key={c.id} c={c} />
              ))}
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}

function Row({ c }: { c: Conversation }) {
  const unread = c.status !== 'declined' && (c.unreadCount > 0 || (c.status === 'pending' && c.mySide === 'barber'));
  const subtitle = conversationSubtitle(c);
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id } })}
      accessibilityLabel={`${unread ? 'Oläst: ' : ''}${c.otherName}. ${subtitle}`}
    >
      <View style={[styles.row, unread && styles.unreadRow, c.status === 'declined' && { opacity: 0.6 }]}>
        <Avatar uri={c.otherAvatarUrl || undefined} name={c.otherName} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.titleLine}>
            <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
              {c.otherName}
            </AppText>
            <AppText variant="caption" color="textMuted">
              {timeAgo(c.lastMessageAt)}
            </AppText>
          </View>
          <AppText variant="caption" color={unread ? 'text' : 'textSecondary'} numberOfLines={2}>
            {subtitle}
          </AppText>
        </View>
        {unread && <View style={styles.dot} />}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  unreadRow: { backgroundColor: colors.surface, borderColor: colors.borderStrong },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
});
