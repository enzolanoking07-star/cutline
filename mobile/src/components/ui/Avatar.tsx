import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { initials } from '@/lib/format';
import { colors } from '@/theme';
import { AppText } from './AppText';

interface Props {
  uri?: string;
  name: string;
  size?: number;
  ring?: boolean;
}

export function Avatar({ uri, name, size = 48, ring }: Props) {
  const [failedUri, setFailedUri] = useState<string>();
  const failed = !!uri && failedUri === uri;
  const dim = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[dim, styles.wrap, ring && styles.ring]}>
      {uri && !failed ? (
        <Image source={{ uri }} style={dim} transition={200} cachePolicy="memory-disk" onError={() => setFailedUri(uri)} accessibilityLabel={name} />
      ) : (
        <AppText variant={size > 56 ? 'title' : 'bodyStrong'} color="textSecondary">
          {initials(name)}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  ring: { borderWidth: 2, borderColor: colors.text },
});
