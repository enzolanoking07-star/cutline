import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { AppText, PressableScale } from '@/components/ui';
import { colors, spacing } from '@/theme';

const LABELS = ['', 'Poor', 'Below expectations', 'Good', 'Great', 'Excellent'];

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <View style={{ alignItems: 'center', gap: spacing.sm }}>
      <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Rating">
        {[1, 2, 3, 4, 5].map((i) => (
          <PressableScale
            key={i}
            onPress={() => onChange(i)}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === i }}
            accessibilityLabel={`${i} star${i > 1 ? 's' : ''}`}
            style={styles.star}
          >
            <Ionicons name={value >= i ? 'star' : 'star-outline'} size={36} color={value >= i ? colors.star : colors.textMuted} />
          </PressableScale>
        ))}
      </View>
      <AppText variant="caption" color="textSecondary" style={{ minHeight: 18 }}>
        {LABELS[value] ?? ''}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  star: { padding: spacing.xs },
});
