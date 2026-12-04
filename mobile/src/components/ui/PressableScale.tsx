import { ReactNode } from 'react';
import { Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

const APressable = Animated.createAnimatedComponent(Pressable);

interface Props extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  /** Scale applied while pressed. */
  pressedScale?: number;
  /** Fade when disabled (default true). */
  dimWhenDisabled?: boolean;
}

/** Pressable with a subtle spring "press-in" used across cards and buttons. */
export function PressableScale({ style, children, pressedScale = 0.97, disabled, dimWhenDisabled = true, ...rest }: Props) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <APressable
      {...rest}
      disabled={disabled}
      accessibilityRole={rest.accessibilityRole ?? 'button'}
      onPressIn={(e) => {
        scale.set(withSpring(pressedScale, { damping: 20, stiffness: 400 }));
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(withSpring(1, { damping: 20, stiffness: 400 }));
        rest.onPressOut?.(e);
      }}
      style={[style, animated, disabled && dimWhenDisabled && { opacity: 0.45 }]}
    >
      {children}
    </APressable>
  );
}
