import { Easing, TextStyle, useColorScheme } from 'react-native';

// iOS on both platforms: a grouped grey background, filled cards with no
// border, large corner radii, and one rounded typeface everywhere.
//
// Nunito stands in for SF Pro Rounded. It is the closest open face with real
// rounded terminals and a weight range that reaches the heavy display numbers.

const light = {
  /** iOS systemGroupedBackground. */
  background: '#F2F2F7',
  /** A card sits on the background, filled, with no border. */
  card: '#FFFFFF',
  /** A control or a day cell: a soft grey fill. */
  fill: '#EFEFF4',
  fillStrong: '#E4E4EA',
  separator: 'rgba(60,60,67,0.12)',
  fg: '#000000',
  mutedFg: '#6E6E73',
  subtleFg: '#A1A1A6',
  primary: '#000000',
  primaryFg: '#FFFFFF',
  success: '#1DB954',
  destructive: '#FF3B30',
  warning: '#FF9500',
  navGlass: 'rgba(255,255,255,0.80)',
  scrim: 'rgba(0,0,0,0.30)',
  shadow: '#000000',
};

const dark: typeof light = {
  background: '#000000',
  card: '#1C1C1E',
  fill: '#2C2C2E',
  fillStrong: '#3A3A3C',
  separator: 'rgba(84,84,88,0.45)',
  fg: '#FFFFFF',
  mutedFg: '#98989F',
  subtleFg: '#6E6E73',
  primary: '#FFFFFF',
  primaryFg: '#000000',
  success: '#30D158',
  destructive: '#FF453A',
  warning: '#FF9F0A',
  navGlass: 'rgba(28,28,30,0.80)',
  scrim: 'rgba(0,0,0,0.50)',
  shadow: '#000000',
};

export type Colors = typeof light;

export const fontsToLoad = {
  Nunito_400Regular: require('@expo-google-fonts/nunito/400Regular/Nunito_400Regular.ttf'),
  Nunito_600SemiBold: require('@expo-google-fonts/nunito/600SemiBold/Nunito_600SemiBold.ttf'),
  Nunito_700Bold: require('@expo-google-fonts/nunito/700Bold/Nunito_700Bold.ttf'),
  Nunito_800ExtraBold: require('@expo-google-fonts/nunito/800ExtraBold/Nunito_800ExtraBold.ttf'),
};

// A custom font picks no weight by itself, so each weight is its own family.
export const font = {
  regular: 'Nunito_400Regular',
  medium: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  heavy: 'Nunito_800ExtraBold',
};

/** iOS type, in a rounded face. */
export const type = {
  /** The one big number on a screen. */
  display: { fontFamily: font.heavy, fontSize: 52, letterSpacing: -1.6 } as TextStyle,
  /** A large navigation title. */
  largeTitle: { fontFamily: font.heavy, fontSize: 30, letterSpacing: -0.6 } as TextStyle,
  title: { fontFamily: font.bold, fontSize: 21, letterSpacing: -0.4 } as TextStyle,
  /** A section header above a group of rows. */
  header: { fontFamily: font.bold, fontSize: 16, letterSpacing: -0.2 } as TextStyle,
  body: { fontFamily: font.regular, fontSize: 16, letterSpacing: -0.2 } as TextStyle,
  strong: { fontFamily: font.medium, fontSize: 16, letterSpacing: -0.2 } as TextStyle,
  label: { fontFamily: font.regular, fontSize: 14, letterSpacing: -0.1 } as TextStyle,
  /** Counts, dates and other small facts. */
  meta: { fontFamily: font.medium, fontSize: 13, letterSpacing: -0.1 } as TextStyle,
  /** Any amount in a row. Tabular, so columns line up. */
  num: { fontFamily: font.bold, fontSize: 16, letterSpacing: -0.3, fontVariant: ['tabular-nums'] } as TextStyle,
  button: { fontFamily: font.bold, fontSize: 17, letterSpacing: -0.3 } as TextStyle,
};

/** The floating tab bar capsule. Lives here so ui and TabBar do not import
 *  each other. */
export const BAR_HEIGHT = 62;

/** iOS radii: big on cards, medium on controls. */
export const radius = { sm: 8, md: 12, lg: 14, xl: 20, xxl: 28, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 34 };

/** The iOS spring-ish curve. Everything in this app moves on it. */
export const ease = Easing.bezier(0.22, 1, 0.36, 1);

/** A card is lifted by a soft shadow, never by a border. */
export const lift = {
  shadowColor: '#000000',
  shadowOpacity: 0.06,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 6 },
  elevation: 2,
};

// ponytail: follows the system setting. No in-app theme switch until asked.
export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

export function useIsDark(): boolean {
  return useColorScheme() === 'dark';
}
