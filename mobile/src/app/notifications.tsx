import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SignInPrompt } from '@/components/auth';
import { AppText, EmptyState, PressableScale, Screen } from '@/components/ui';
import { notify } from '@/lib/confirm';
import { notificationIcon, notificationTarget, timeAgo } from '@/lib/notifications';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { useNotifications } from '@/state/Notifications';
import { useSession } from '@/state/Session';
import { colors, radius, spacing } from '@/theme';
import type { AppNotification } from '@/types/models';

export default function NotificationsScreen() {
  const { status } = useSession();
  if (status !== 'signedIn') {
    return <SignInPrompt title="Notiser" message="Logga in för att se uppdateringar om dina bokningar." redirect="/notifications" />;
  }
  return <NotificationList />;
}

function NotificationList() {
  const { role } = useSession();
  const { dataVersion } = useAppState();
  const { refreshUnread } = useNotifications();
  const [version, setVersion] = useState(0);
  const { data, loading, error, reload } = useAsync(() => api.getNotifications(role ?? undefined), [dataVersion, version, role]);
  const [readLocally, setReadLocally] = useState<Set<string>>(new Set());
  const isUnread = (n: AppNotification) => !n.readAt && !readLocally.has(n.id);
  const unread = (data ?? []).filter(isUnread);

  async function markRead(ids?: string[]) {
    setReadLocally((prev) => new Set([...prev, ...(ids ?? (data ?? []).map((n) => n.id))]));
    try {
      await api.markNotificationsRead(ids);
    } catch (e) {
      notify('Något gick fel', (e as Error).message);
      setVersion((v) => v + 1);
    } finally {
      refreshUnread();
    }
  }

  function open(n: AppNotification) {
    if (isUnread(n)) markRead([n.id]);
    const target = role ? notificationTarget(n, role) : null;
    if (target) router.push(target);
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            unread.length > 0 ? (
              <PressableScale onPress={() => markRead()} accessibilityLabel="Markera alla som lästa" style={{ paddingHorizontal: spacing.sm }}>
                <AppText variant="caption" style={{ fontWeight: '600' }}>
                  Markera alla som lästa
                </AppText>
              </PressableScale>
            ) : null,
        }}
      />
      <Screen edges={[]} refreshing={loading && !!data} onRefresh={reload}>
        <View style={{ gap: spacing.sm, paddingTop: spacing.md }}>
          {loading && !data ? (
            <ActivityIndicator color={colors.text} style={{ marginTop: spacing.huge }} />
          ) : error && !data ? (
            <EmptyState icon="cloud-offline-outline" title="Kunde inte hämta notiserna" message={error.message} actionLabel="Försök igen" onAction={reload} />
          ) : !data?.length ? (
            <EmptyState icon="notifications-off-outline" title="Du är ikapp" message="Uppdateringar och påminnelser om dina bokningar visas här." />
          ) : (
            data.map((n) => (
              <PressableScale key={n.id} onPress={() => open(n)} accessibilityLabel={`${isUnread(n) ? 'Oläst: ' : ''}${n.title}. ${n.body}`}>
                <View style={[styles.row, isUnread(n) && styles.unreadRow]}>
                  <View style={styles.icon}>
                    <Ionicons name={notificationIcon(n.type) as keyof typeof Ionicons.glyphMap} size={18} color={colors.text} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.titleLine}>
                      <AppText variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                        {n.title}
                      </AppText>
                      <AppText variant="caption" color="textMuted">
                        {timeAgo(n.createdAt)}
                      </AppText>
                    </View>
                    <AppText variant="caption" color="textSecondary" numberOfLines={3}>
                      {n.body}
                    </AppText>
                  </View>
                  {isUnread(n) && <View style={styles.dot} />}
                </View>
              </PressableScale>
            ))
          )}
        </View>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start', padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  unreadRow: { backgroundColor: colors.surface, borderColor: colors.borderStrong },
  icon: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: 6 },
});
