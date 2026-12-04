import { StyleSheet, View } from 'react-native';
import { colors, spacing } from '@/theme';

export function Divider({ spacing: s = spacing.lg }: { spacing?: number }) {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: s }} />;
}
