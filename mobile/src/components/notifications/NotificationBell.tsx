import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText, PressableScale } from '@/components/ui';
import { useNotifications } from '@/state/Notifications';
import { colors, radius } from '@/theme';

export function NotificationBell() {
  const { unread } = useNotifications();
  const label = unread ? `Notifications, ${unread} unread` : 'Notifications';
  return (
    <PressableScale onPress={() => router.push('/notifications')} accessibilityLabel={label} style={styles.btn}>
      <Ionicons name="notifications-outline" size={20} color={colors.text} />
      {unread > 0 && (
        <View style={styles.badge}>
          <AppText style={styles.badgeText}>{unread > 9 ? '9+' : String(unread)}</AppText>
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 10, lineHeight: 12, fontWeight: '700', color: colors.textInverse },
});
