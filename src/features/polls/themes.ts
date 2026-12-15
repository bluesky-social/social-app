/**
 * Poll color themes. `default` keeps the standard design-system colors.
 */
export type PollTheme =
  'default' | 'red' | 'pink' | 'orange' | 'green' | 'blue' | 'purple'

export type PollThemeColors = {
  /** Brand color, for swatches and the dark-mode wash. */
  strong: string
  /** Light-mode wash behind unselected results. */
  tint: string
  /**
   * Deep shade of `strong`: the selected fill in every mode (white text on it
   * passes 4.5:1), and text and outlines in light mode.
   */
  icon: string
  /**
   * Text and outlines in dim and dark mode, at least 4.5:1 on the dim
   * background. Matches `strong` except where `strong` is too dark there.
   */
  bright: string
  /** "Add option" pill: `strong` at 15% over `tint`, so it reads as a button. */
  buttonBg: string
  /** Pill while pressed: `strong` at 22% over `tint`. */
  buttonBgPressed: string
}

export const POLL_THEMES: Exclude<PollTheme, 'default'>[] = [
  'red',
  'pink',
  'orange',
  'green',
  'blue',
  'purple',
]

export const POLL_THEME_COLORS: Record<
  Exclude<PollTheme, 'default'>,
  PollThemeColors
> = {
  red: {
    strong: '#F2224C',
    tint: '#FBE8EA',
    icon: '#D40D35',
    bright: '#F43F63',
    buttonBg: '#FACAD2',
    buttonBgPressed: '#F9BCC7',
  },
  pink: {
    strong: '#EC4899',
    tint: '#FBEBF3',
    icon: '#CF1671',
    bright: '#EC4899',
    buttonBg: '#F9D3E5',
    buttonBgPressed: '#F8C7DF',
  },
  orange: {
    strong: '#F26022',
    tint: '#FBEDE7',
    icon: '#C1420B',
    bright: '#F26022',
    buttonBg: '#FAD8C9',
    buttonBgPressed: '#F9CEBC',
  },
  green: {
    strong: '#09B35E',
    tint: '#EAF6ED',
    icon: '#068043',
    bright: '#09B35E',
    buttonBg: '#C8ECD8',
    buttonBgPressed: '#B8E7CE',
  },
  blue: {
    strong: '#006AFF',
    tint: '#E6EDFE',
    icon: '#0062EB',
    bright: '#2982FF',
    buttonBg: '#C4D9FE',
    buttonBgPressed: '#B3D0FE',
  },
  purple: {
    strong: '#8679FC',
    tint: '#F0EFFE',
    icon: '#6251FB',
    bright: '#8679FC',
    buttonBg: '#E0DDFE',
    buttonBgPressed: '#D9D5FE',
  },
}

/**
 * Colors for a theme, or `undefined` for the default look. Accepts any string
 * because posted polls may carry theme names this client doesn't know yet;
 * those fall back to the default.
 */
export function getPollThemeColors(
  theme: string | undefined,
): PollThemeColors | undefined {
  return theme && Object.hasOwn(POLL_THEME_COLORS, theme)
    ? POLL_THEME_COLORS[theme as Exclude<PollTheme, 'default'>]
    : undefined
}

/**
 * The accessible shades for a theme in the current color mode: `line` for
 * outlines, swatches and text, and `fill` for the selected option, which
 * always carries white text.
 */
export function getPollThemeShades(colors: PollThemeColors, isLight: boolean) {
  return {
    line: isLight ? colors.icon : colors.bright,
    fill: colors.icon,
  }
}

/**
 * Solid color you'd see with `fg` at `alpha` painted over `bg`. Both are
 * `#rrggbb`.
 */
export function compositeColor(fg: string, alpha: number, bg: string) {
  const f = toRgb(fg)
  const b = toRgb(bg)
  return (
    '#' +
    f
      .map((c, i) =>
        Math.round(c * alpha + b[i] * (1 - alpha))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

function toRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** WCAG relative luminance of a `#rrggbb` color. */
function luminance(hex: string) {
  const [r, g, b] = toRgb(hex).map(c => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio between two `#rrggbb` colors, from 1 to 21. */
export function contrastRatio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * `color`, lightened on dark backgrounds or darkened on light ones just enough
 * to reach `min` contrast on `bg` (AA for normal text by default), so it keeps
 * its hue.
 */
export function withContrast(color: string, bg: string, min = 4.5) {
  const toward = luminance(bg) < 0.5 ? '#ffffff' : '#000000'
  for (let amount = 0; amount <= 1; amount += 0.05) {
    const candidate = compositeColor(toward, amount, color)
    if (contrastRatio(candidate, bg) >= min) return candidate
  }
  return toward
}
