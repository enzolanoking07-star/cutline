import { Platform, TextStyle } from 'react-native';

/**
 * Type scale. System fonts keep the bundle small and render crisply on both platforms;
 * a brand typeface can be swapped in here later via expo-font without touching screens.
 */
const family = Platform.select({ ios: 'System', android: 'sans-serif', default: 'System' });

export const typography = {
  display: { fontFamily: family, fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.8 },
  title: { fontFamily: family, fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.4 },
  heading: { fontFamily: family, fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontFamily: family, fontSize: 15, lineHeight: 22, fontWeight: '400' },
  bodyStrong: { fontFamily: family, fontSize: 15, lineHeight: 22, fontWeight: '600' },
  caption: { fontFamily: family, fontSize: 13, lineHeight: 18, fontWeight: '400' },
  label: { fontFamily: family, fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
} satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;
