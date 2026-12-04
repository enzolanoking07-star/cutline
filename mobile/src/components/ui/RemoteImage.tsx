import { Ionicons } from '@expo/vector-icons';
import { Image, ImageProps } from 'expo-image';
import { useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors } from '@/theme';

interface Props extends Omit<ImageProps, 'source' | 'style'> {
  uri?: string;
  style?: StyleProp<ViewStyle>;
  /** Icon shown when the image is missing; pass null for a plain surface. */
  fallbackIcon?: keyof typeof Ionicons.glyphMap | null;
}

/** expo-image with caching, fade-in and a calm fallback when an image fails to load. */
export function RemoteImage({ uri, style, fallbackIcon = 'cut-outline', contentFit = 'cover', ...rest }: Props) {
  // Remember which URI failed, so a new URI (e.g. after an upload) is tried again.
  const [failedUri, setFailedUri] = useState<string>();
  const failed = !!uri && failedUri === uri;
  if (!uri || failed) {
    return (
      <View style={[styles.fallback, style]}>
        {fallbackIcon && <Ionicons name={fallbackIcon} size={28} color={colors.textMuted} />}
      </View>
    );
  }
  return (
    <Image
      {...rest}
      source={{ uri }}
      style={[{ backgroundColor: colors.surfaceRaised }, style as object]}
      contentFit={contentFit}
      transition={250}
      cachePolicy="memory-disk"
      onError={() => setFailedUri(uri)}
    />
  );
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
