/**
 * Lumen colour palette (provisional: the owner may change any value).
 * The same values are exposed as CSS custom properties in styles.css.
 * The Canvas is created with `flat`, so these colours render as written.
 */
export const theme = {
  bg: '#F3F1EE',
  card: '#FFFFFF',
  ink: '#1F2328',
  muted: '#8A8F98',
  line: '#D9D6D1',
  blue: '#3D6BF2',
  yellow: '#F5C542',
  pink: '#F25CA2',
  green: '#2FB574',
  red: '#E5604D',
  dark: '#1E1F24',
} as const;

export type ThemeColor = keyof typeof theme;
