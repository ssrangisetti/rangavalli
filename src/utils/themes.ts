import type { FloorThemeId } from '../types/muggu';

export interface FloorTheme {
  id: FloorThemeId;
  name: string;
  subtitle: string;
  bg: string;
  bgRadial: string;
  chalk: string;
  dotColor: string;
  axisColor: string;
  doubleAccent: string;
  borderTint: string;
}

export const FLOOR_THEMES: Record<FloorThemeId, FloorTheme> = {
  kavi: {
    id: 'kavi',
    name: 'Kavi Red Oxide',
    subtitle: 'Traditional terracotta courtyard',
    bg: '#68271E',
    bgRadial: '#7F3328',
    chalk: '#FCF8F0',
    dotColor: 'rgba(255, 240, 220, 0.72)',
    axisColor: 'rgba(255, 224, 185, 0.18)',
    doubleAccent: '#D99B26',
    borderTint: '#4A1912',
  },
  slate: {
    id: 'slate',
    name: 'Morning Vaakili',
    subtitle: 'Wet charcoal courtyard stone',
    bg: '#232225',
    bgRadial: '#302E33',
    chalk: '#FAF6EE',
    dotColor: 'rgba(250, 244, 232, 0.68)',
    axisColor: 'rgba(250, 244, 232, 0.14)',
    doubleAccent: '#D4573B',
    borderTint: '#161518',
  },
  sandstone: {
    id: 'sandstone',
    name: 'Temple Sandstone',
    subtitle: 'Warm parchment with red kavi chalk',
    bg: '#EFE4D2',
    bgRadial: '#F7EFE2',
    chalk: '#8E2D1F',
    dotColor: 'rgba(130, 52, 36, 0.62)',
    axisColor: 'rgba(130, 52, 36, 0.16)',
    doubleAccent: '#C98A1B',
    borderTint: '#D8C5AA',
  },
  indigo: {
    id: 'indigo',
    name: 'Festive Indigo',
    subtitle: 'Sankranti twilight floor',
    bg: '#192236',
    bgRadial: '#23304C',
    chalk: '#FDF7E7',
    dotColor: 'rgba(246, 218, 152, 0.72)',
    axisColor: 'rgba(246, 218, 152, 0.16)',
    doubleAccent: '#E2A83B',
    borderTint: '#0F1524',
  },
  emerald: {
    id: 'emerald',
    name: 'Banana Leaf',
    subtitle: 'Deep temple courtyard green',
    bg: '#19372D',
    bgRadial: '#224A3C',
    chalk: '#FCF8EE',
    dotColor: 'rgba(248, 236, 200, 0.7)',
    axisColor: 'rgba(248, 236, 200, 0.16)',
    doubleAccent: '#E0A12C',
    borderTint: '#10241D',
  },
};

export interface RangoliColor {
  id: string;
  name: string;
  hex: string;
}

export const RANGOLI_PALETTE: RangoliColor[] = [
  { id: 'theme', name: 'Chalk (Theme)', hex: 'theme' },
  { id: 'muggupindi', name: 'Muggupindi White', hex: '#FCF8F0' },
  { id: 'kumkum', name: 'Kumkum Vermilion', hex: '#D63B29' },
  { id: 'pasupu', name: 'Pasupu Turmeric', hex: '#EAB32E' },
  { id: 'marigold', name: 'Banthi Marigold', hex: '#EA7324' },
  { id: 'lotus', name: 'Kamalam Rose', hex: '#E05B86' },
  { id: 'peacock', name: 'Nemali Teal', hex: '#28A69E' },
  { id: 'neeli', name: 'Neeli Indigo', hex: '#4E7AD6' },
  { id: 'pacha', name: 'Leaf Green', hex: '#55B35C' },
  { id: 'kavi', name: 'Kavi Ochre', hex: '#9A3422' },
];

export const FILL_PALETTE: RangoliColor[] = [
  { id: 'none', name: 'No Fill', hex: 'none' },
  { id: 'kumkum-fill', name: 'Kumkum', hex: 'rgba(214, 59, 41, 0.65)' },
  { id: 'pasupu-fill', name: 'Pasupu', hex: 'rgba(246, 214, 42, 0.72)' },
  { id: 'marigold-fill', name: 'Marigold', hex: 'rgba(242, 134, 24, 0.68)' },
  { id: 'lotus-fill', name: 'Lotus Pink', hex: 'rgba(224, 52, 136, 0.66)' },
  { id: 'neeli-fill', name: 'Neeli Sky', hex: 'rgba(28, 174, 232, 0.68)' },
  { id: 'peacock-fill', name: 'Peacock Teal', hex: 'rgba(40, 166, 158, 0.62)' },
  { id: 'leaf-fill', name: 'Mango Leaf', hex: 'rgba(62, 170, 62, 0.68)' },
  { id: 'matti-fill', name: 'Matti Clay Brown', hex: 'rgba(132, 72, 28, 0.75)' },
  { id: 'chalk-fill', name: 'Muggupindi Cream', hex: 'rgba(252, 248, 240, 0.85)' },
];
