import { Ionicons } from '@expo/vector-icons';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { colors } from '@/theme';
import { PressableScale } from './PressableScale';

interface Props {
  name: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  label: string;
  size?: number;
  translucent?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({ name, onPress, label, size = 40, translucent, style }: Props) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={label}
      hitSlop={8}
      style={[
        styles.base,
        { width: size, height: size, backgroundColor: translucent ? 'rgba(10,10,11,0.6)' : colors.surfaceRaised },
        style,
      ]}
    >
      <Ionicons name={name} size={size * 0.48} color={colors.text} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
