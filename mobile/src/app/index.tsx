import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, RemoteImage } from '@/components/ui';
import { welcomeHero } from '@/data/images';
import { LoadingScreen } from '@/components/auth';
import { homeForRole } from '@/components/navigation/roleHome';
import { useSession } from '@/state/Session';
import { colors, screenPadding, spacing } from '@/theme';

const POINTS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'pricetag-outline', text: 'Tydliga priser som frisörerna själva sätter' },
  { icon: 'shield-checkmark-outline', text: 'Recensioner bara från riktiga bokningar' },
  { icon: 'calendar-outline', text: 'Boka på sekunder, avboka gratis upp till 24 h före' },
];

/** Welcome. Guests can browse barbers; an account is needed to book. */
export default function Welcome() {
  const session = useSession();
  if (session.status === 'loading') return <LoadingScreen />;
  if (session.status === 'signedIn') return <Redirect href={homeForRole(session.role, session.context)} />;

  return (
    <View style={styles.root}>
      <RemoteImage uri={welcomeHero} style={StyleSheet.absoluteFill} fallbackIcon={null} />
      <LinearGradient colors={['rgba(10,10,11,0.2)', 'rgba(10,10,11,0.75)', colors.background]} locations={[0, 0.45, 0.8]} style={StyleSheet.absoluteFill} />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <Animated.View entering={FadeInDown.duration(600)} style={styles.brand}>
          <Image source={require('../../assets/brand-mark.png')} style={{ width: 24, height: 24 }} accessibilityIgnoresInvertColors />
          <AppText variant="label" style={{ letterSpacing: 3 }}>
            Cutline
          </AppText>
        </Animated.View>

        <View style={{ gap: spacing.xxl }}>
          <Animated.View entering={FadeInDown.delay(150).duration(600)} style={{ gap: spacing.md }}>
            <AppText variant="display">Snygga klippningar.{'\n'}Schyssta priser.</AppText>
            <AppText color="textSecondary" style={{ fontSize: 16 }}>
              Upptäck fristående frisörer nära dig, jämför priser och boka nästa klippning.
            </AppText>
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(300).duration(600)} style={{ gap: spacing.md }}>
            {POINTS.map((p) => (
              <View key={p.text} style={styles.point}>
                <Ionicons name={p.icon} size={18} color={colors.accent} />
                <AppText color="textSecondary">{p.text}</AppText>
              </View>
            ))}
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(450).duration(600)} style={{ gap: spacing.md }}>
            <Button title="Hitta en frisör" size="lg" icon="search" onPress={() => router.push('/home')} />
            <Button title="Logga in" size="lg" variant="ghost" onPress={() => router.push('/sign-in')} />
            <Pressable onPress={() => router.push({ pathname: '/sign-up', params: { role: 'barber' } })} accessibilityRole="link" style={{ paddingVertical: spacing.sm }}>
              <AppText color="textSecondary" align="center">
                Är du frisör? <AppText style={{ fontWeight: '600' }}>Gå med i Cutline</AppText>
              </AppText>
            </Pressable>
          </Animated.View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  safe: { flex: 1, justifyContent: 'space-between', paddingHorizontal: screenPadding, paddingBottom: spacing.lg },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.md },
  point: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
