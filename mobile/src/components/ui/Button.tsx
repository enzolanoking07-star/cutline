import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, ColorToken, radius, spacing } from '@/theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface Props {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  size?: 'md' | 'lg' | 'sm';
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

const variants: Record<Variant, { bg: string; fg: ColorToken; border?: string }> = {
  primary: { bg: colors.text, fg: 'textInverse' },
  secondary: { bg: colors.surfaceRaised, fg: 'text', border: colors.border },
  ghost: { bg: 'transparent', fg: 'text', border: colors.borderStrong },
  danger: { bg: 'transparent', fg: 'danger', border: colors.danger },
};

const heights = { sm: 36, md: 48, lg: 56 };

export function Button({ title, onPress, variant = 'primary', size = 'md', icon, loading, disabled, fullWidth, style }: Props) {
  const v = variants[variant];
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityLabel={title}
      style={[
        styles.base,
        { backgroundColor: v.bg, height: heights[size], borderColor: v.border ?? v.bg, paddingHorizontal: size === 'sm' ? spacing.md : spacing.xl },
        fullWidth && { alignSelf: 'stretch' },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors[v.fg]} />
      ) : (
        <View style={styles.row}>
          {icon && <Ionicons name={icon} size={size === 'sm' ? 16 : 18} color={colors[v.fg]} />}
          <AppText variant={size === 'sm' ? 'caption' : 'bodyStrong'} color={v.fg} style={size === 'sm' && { fontWeight: '600' }}>
            {title}
          </AppText>
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
