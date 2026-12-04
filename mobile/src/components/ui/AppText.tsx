import { Text, TextProps } from 'react-native';
import { colors, ColorToken, typography, TypographyVariant } from '@/theme';

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  color?: ColorToken;
  align?: 'left' | 'center' | 'right';
}

export function AppText({ variant = 'body', color = 'text', align, style, ...rest }: AppTextProps) {
  return <Text {...rest} style={[typography[variant], { color: colors[color], textAlign: align }, style]} />;
}
