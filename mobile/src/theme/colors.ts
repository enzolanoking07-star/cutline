/**
 * Cutline colour tokens.
 * Dark-first palette: near-black surfaces, white type, restrained greys.
 * A single warm accent is reserved for ratings and key highlights so the UI stays calm.
 */
export const colors = {
  background: '#0A0A0B',
  surface: '#141416',
  surfaceRaised: '#1C1C1F',
  surfaceHigh: '#26262A',
  border: '#2A2A2E',
  borderStrong: '#3A3A40',

  text: '#FFFFFF',
  textSecondary: '#A1A1AA',
  textMuted: '#6B6B73',
  textInverse: '#0A0A0B',

  accent: '#E8D5B0', // muted champagne, used sparingly
  star: '#F5C451',
  success: '#4ADE80',
  warning: '#FBBF24',
  danger: '#F87171',
  info: '#93C5FD',

  overlay: 'rgba(0,0,0,0.55)',
  transparent: 'transparent',
} as const;

export type ColorToken = keyof typeof colors;
