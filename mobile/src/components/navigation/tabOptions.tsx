import { Ionicons } from '@expo/vector-icons';
import { Platform, type ColorValue } from 'react-native';
import { colors } from '@/theme';

/** Shared bottom-tab styling for the customer and barber areas. */
export const tabScreenOptions = {
  headerShown: false,
  tabBarActiveTintColor: colors.text,
  tabBarInactiveTintColor: colors.textMuted,
  tabBarStyle: {
    backgroundColor: colors.background,
    borderTopColor: colors.border,
    borderTopWidth: 0.5,
    // Native tab bars size themselves around the safe area; web has no inset, so give labels room.
    ...(Platform.OS === 'web' ? { height: 64, paddingBottom: 8, paddingTop: 6 } : null),
  },
  tabBarLabelStyle: { fontSize: 11, lineHeight: 15, fontWeight: '600' as const },
  sceneStyle: { backgroundColor: colors.background },
  tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.textInverse, fontSize: 10, fontWeight: '700' as const },
};

/** Tab bar icon factory. */
export function tabIcon(name: React.ComponentProps<typeof Ionicons>['name']) {
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} color={color as string} size={size - 2} />;
  }
  return TabIcon;
}
