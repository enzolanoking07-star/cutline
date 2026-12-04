import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, radius, spacing, typography } from '@/theme';

interface Props {
  value?: string;
  onChangeText?: (t: string) => void;
  placeholder?: string;
  /** When set, the bar acts as a button (e.g. on Home, navigates to Explore). */
  onPress?: () => void;
  autoFocus?: boolean;
}

export function SearchBar({ value, onChangeText, placeholder = 'Search barbers, areas, styles', onPress, autoFocus }: Props) {
  const content = (
    <View style={styles.bar} pointerEvents={onPress ? 'none' : 'auto'}>
      <Ionicons name="search" size={18} color={colors.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        autoFocus={autoFocus}
        returnKeyType="search"
        autoCorrect={false}
        maxLength={80}
        editable={!onPress}
        accessibilityLabel="Search"
      />
      {!!value && !onPress && (
        <Pressable onPress={() => onChangeText?.('')} hitSlop={10} accessibilityLabel="Clear search">
          <Ionicons name="close-circle" size={18} color={colors.textMuted} />
        </Pressable>
      )}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="search">
      {content}
    </Pressable>
  ) : (
    content
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 50,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: { flex: 1, color: colors.text, ...typography.body, paddingVertical: 0 },
});
