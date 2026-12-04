import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { colors, spacing } from '@/theme';
import { AppText } from './AppText';
import { Card } from './Card';

interface Props {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  hint?: string;
}

export function StatCard({ label, value, icon, hint }: Props) {
  return (
    <Card style={styles.card}>
      <View style={styles.icon}>
        <Ionicons name={icon} size={16} color={colors.text} />
      </View>
      <AppText variant="title" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      <AppText variant="caption" color="textSecondary">
        {label}
      </AppText>
      {hint && (
        <AppText variant="caption" color="textMuted" style={{ marginTop: 2 }}>
          {hint}
        </AppText>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, minWidth: '45%', gap: spacing.xxs },
  icon: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
});
