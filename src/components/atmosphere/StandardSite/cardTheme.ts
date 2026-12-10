import {contrastRatio, hexToRgb, rgbToHex} from '#/alf/util/colorGeneration'
import {getLegiblePublicationTheme} from '#/components/atmosphere/StandardSite/utils'
import {type app} from '#/lexicons'

/** How vivid a color has to be, in OKLCH chroma, before it's toned down. */
const LOUD_CHROMA = 0.2
/** The lightest a toned-down color can be, in OKLCH lightness from 0 to 1. */
const MAX_LIGHTNESS = 0.42
/** The most vivid a toned-down color can be, in OKLCH chroma. */
const MAX_CHROMA = 0.13
/**
 * OKLCH hues, in degrees, that are left as published however vivid. A deep
 * yellow or amber is a brown, which is no longer the publisher's color.
 */
const KEPT_HUES = [60, 120]

/**
 * A publication's colors for a card that fills with them. Publishers pick
 * these for their own site, where a neon magenta can work.
 * Side by side in a feed the loud ones clash, so those are brought to a deep
 * tone of their own hue. Most colors, and all yellows, are left as published.
 */
export function getPublicationCardTheme(
  view: app.bsky.embed.external.ViewArticlePublication,
) {
  const theme = getLegiblePublicationTheme(view)
  if (!theme) return undefined
  const accent = toDeepTone(theme.accent)
  if (accent === theme.accent) return theme
  /* The publisher's text color stays if it still reads on the deeper color. */
  if ((contrastRatio(accent, theme.accentForeground) ?? 0) >= 4.5) {
    return {accent, accentForeground: theme.accentForeground}
  }
  const onWhite = contrastRatio(accent, '#ffffff') ?? 0
  const onBlack = contrastRatio(accent, '#000000') ?? 0
  return {accent, accentForeground: onWhite >= onBlack ? '#ffffff' : '#000000'}
}

/**
 * Caps a loud color's lightness and chroma, keeping its hue. Done in OKLCH,
 * where lowering one of them doesn't visibly shift the others.
 */
export function toDeepTone(hex: string) {
  const rgb = hexToRgb(hex)
  if (!rgb) return hex
  const [l, c, h] = rgbToOklch(rgb.r, rgb.g, rgb.b)
  const degrees = ((h * 180) / Math.PI + 360) % 360
  const isKeptHue = degrees >= KEPT_HUES[0] && degrees <= KEPT_HUES[1]
  if (c <= LOUD_CHROMA || isKeptHue) return hex
  const [r, g, b] = oklchToRgb(
    Math.min(l, MAX_LIGHTNESS),
    Math.min(c, MAX_CHROMA),
    h,
  )
  return rgbToHex(r, g, b)
}

function srgbToLinear(value: number) {
  const v = value / 255
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}

function linearToSrgb(value: number) {
  const v =
    value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055
  return Math.round(255 * Math.max(0, Math.min(1, v)))
}

/** Lightness, chroma and hue (in radians) of an sRGB color. */
function rgbToOklch(red: number, green: number, blue: number) {
  const r = srgbToLinear(red)
  const g = srgbToLinear(green)
  const b = srgbToLinear(blue)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const b2 = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [lightness, Math.hypot(a, b2), Math.atan2(b2, a)] as const
}

function oklchToRgb(lightness: number, chroma: number, hue: number) {
  const a = chroma * Math.cos(hue)
  const b = chroma * Math.sin(hue)
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ] as const
}
