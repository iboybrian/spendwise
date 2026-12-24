import { useColorScheme } from '@/hooks/use-color-scheme';

// Palette, type and shape taken from the iBank UI kit. The kit's own greys, green and
// red fall under 4.5:1 as text on white, so those are darkened; it ships no dark mode,
// so `dark` is ours, built from the same indigo.
const light = {
  header: '#3629B7',
  onHeaderMuted: '#D5D2F2',
  bg: '#FFFFFF',
  card: '#FFFFFF',
  text: '#343434',
  muted: '#6E6E7A',
  border: '#E6E5F0',
  soft: '#F2F1F9',
  primary: '#3629B7', // fills, with white on top
  accent: '#3629B7', // text and icons on bg/card
  positive: '#0B7F69',
  negative: '#D92B50',
  hero: '#1E1671',
  skeleton: '#E6E5F0',
};

const dark: typeof light = {
  header: '#221A7A',
  onHeaderMuted: '#C3BFE8',
  bg: '#12111F',
  card: '#1D1B31',
  text: '#F4F3FB',
  muted: '#A9A6C4',
  border: '#302D4D',
  soft: '#2A2745',
  primary: '#5655B9',
  accent: '#A8A3D7',
  positive: '#52D5BA',
  negative: '#FF7A93',
  hero: '#2A2090',
  skeleton: '#302D4D',
};

/** On the hero card, which is dark in both schemes. */
export const HERO = {
  text: '#FFFFFF',
  muted: '#D5D2F2',
  negative: '#FF8FA5',
  circle: '#1573FF',
  circleLight: '#4EB4FF',
};

// Each weight is its own family: don't pair these with `fontWeight`, Android and web
// would fake a second bold on top.
export const FONT = {
  regular: 'Poppins-Regular',
  medium: 'Poppins-Medium',
  semibold: 'Poppins-SemiBold',
};

export const RADIUS = { icon: 10, card: 15, sheet: 30 };

export const cardShadow = {
  shadowColor: '#3629B7',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.1,
  shadowRadius: 24,
  elevation: 3,
};

export const useTheme = () => (useColorScheme() === 'dark' ? dark : light);
