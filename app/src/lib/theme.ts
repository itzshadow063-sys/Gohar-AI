/**
 * One place for the brand. The logo, app icons and loading screen are drawn by
 * scripts/brand.mjs (a gem rising from an open book, emerald and gold).
 */
export const APP_NAME = 'Gohar AI';
export const PUBLISHER = 'Gohar Publishers';

const ACCENT = '#0E6B4F'; // emerald, same as the logo
const ACCENT_SOFT = '#E7F2EE';

export const colors = {
  bg: '#FFFFFF',
  surface: '#F6F7F8',
  surfaceStrong: '#EEF0F2',
  line: '#E4E6E9',
  ink: '#16191D',
  inkSoft: '#3C434B',
  muted: '#646C76', // 5.2:1 on white
  accent: ACCENT, // 6.4:1 on white
  accentSoft: ACCENT_SOFT,
  onAccent: '#FFFFFF',
  userBubble: '#F1F3F4',
  warnBg: '#FFF6E5',
  warnInk: '#7A4B00',
  errorBg: '#FDECEC',
  errorInk: '#9B1C1C',
  overlay: 'rgba(16, 19, 23, 0.38)',
};

/** Brand colours (logo and loading screen). Made with scripts/brand.mjs. */
export const brand = {
  green: '#0E6B4F',
  gold: '#F2C65A',
  onGreen: '#FFFFFF',
  onGreenSoft: 'rgba(255, 255, 255, 0.82)',
  onGreenFaint: 'rgba(255, 255, 255, 0.62)',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };

/** Minimum touch size (Android guideline: 48dp). */
export const TAP = 48;

export const fonts = {
  urdu: 'NotoNastaliqUrdu_400Regular',
};

export const type = {
  title: { fontSize: 24, lineHeight: 32, fontWeight: '700' as const },
  heading: { fontSize: 19, lineHeight: 26, fontWeight: '600' as const },
  body: { fontSize: 16, lineHeight: 24 },
  small: { fontSize: 13, lineHeight: 18 },
  /** Nastaliq needs much taller lines than Latin text. */
  urduLineHeight: 2.05,
};
