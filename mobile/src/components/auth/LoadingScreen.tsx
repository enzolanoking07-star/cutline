import { ActivityIndicator, View } from 'react-native';
import { colors } from '@/theme';

export function LoadingScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={colors.text} />
    </View>
  );
}
