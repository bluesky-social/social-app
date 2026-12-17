const BASE83 =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~'

function decode83(value: string) {
  let result = 0
  for (const char of value) {
    const digit = BASE83.indexOf(char)
    if (digit < 0) return NaN
    result = result * 83 + digit
  }
  return result
}

function srgbToLinear(value: number) {
  const v = value / 255
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}

function linearToSrgb(value: number) {
  const v = Math.max(0, Math.min(1, value))
  const srgb = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055
  return Math.round(srgb * 255)
}

function signPow(value: number, exp: number) {
  return Math.sign(value) * Math.pow(Math.abs(value), exp)
}

type Rgb = [number, number, number]

/**
 * The components of a Blurhash as linear RGB, in rows of `numX`. The first is
 * the image's average color. Returns undefined for a hash that can't be read.
 */
function parseBlurhash(hash: string) {
  if (hash.length < 6) return undefined
  const sizeFlag = decode83(hash[0])
  const numX = (sizeFlag % 9) + 1
  const numY = Math.floor(sizeFlag / 9) + 1
  if (hash.length !== 4 + 2 * numX * numY) return undefined
  const maxAc = (decode83(hash[1]) + 1) / 166
  const dc = decode83(hash.slice(2, 6))
  if (Number.isNaN(maxAc) || Number.isNaN(dc)) return undefined

  const components: Rgb[] = [
    [
      srgbToLinear(dc >> 16),
      srgbToLinear((dc >> 8) & 255),
      srgbToLinear(dc & 255),
    ],
  ]
  for (let i = 1; i < numX * numY; i++) {
    const ac = decode83(hash.slice(4 + i * 2, 6 + i * 2))
    if (Number.isNaN(ac)) return undefined
    components.push([
      signPow((Math.floor(ac / 361) - 9) / 9, 2) * maxAc,
      signPow(((Math.floor(ac / 19) % 19) - 9) / 9, 2) * maxAc,
      signPow(((ac % 19) - 9) / 9, 2) * maxAc,
    ])
  }
  return {numX, numY, components}
}

type ParsedBlurhash = NonNullable<ReturnType<typeof parseBlurhash>>

/** The sRGB color at a point of the image, with x and y from 0 to 1. */
function colorAt(
  {numX, numY, components}: ParsedBlurhash,
  x: number,
  y: number,
) {
  const color = [0, 0, 0]
  for (let j = 0; j < numY; j++) {
    for (let i = 0; i < numX; i++) {
      const basis = Math.cos(Math.PI * x * i) * Math.cos(Math.PI * y * j)
      const component = components[j * numX + i]
      for (let c = 0; c < 3; c++) color[c] += component[c] * basis
    }
  }
  return color.map(linearToSrgb) as Rgb
}

/**
 * How far down the image to read, from 0 (top) to 1 (bottom). Just short of
 * the edge, where the few components of a hash still follow the image.
 */
const EDGE_POSITION = 0.94

/**
 * The color along the bottom edge of the image a Blurhash was made from, as
 * hex. The hash needs one horizontal component, so every vertical component
 * is an average across the image's width. Returns undefined for a hash that
 * can't be read.
 */
export function bottomColorFromBlurhash(hash: string): string | undefined {
  const parsed = parseBlurhash(hash)
  if (!parsed || parsed.numX !== 1) return undefined
  return toHex(colorAt(parsed, 0, EDGE_POSITION))
}

/** How many points to read across and down a hash for its tint. */
const TINT_GRID = 12

/**
 * The main color of the image a Blurhash was made from, as hex. See
 * `mainColorFromPixels`. Returns undefined for a hash that can't be read.
 */
export function mainColorFromBlurhash(hash: string): string | undefined {
  const parsed = parseBlurhash(hash)
  if (!parsed) return undefined
  const pixels: Rgb[] = []
  for (let y = 0; y < TINT_GRID; y++) {
    for (let x = 0; x < TINT_GRID; x++) {
      pixels.push(colorAt(parsed, (x + 0.5) / TINT_GRID, (y + 0.5) / TINT_GRID))
    }
  }
  return mainColorFromPixels(pixels)
}

/**
 * A dark tint in the main color of the image a Blurhash was made from, as
 * hex. See `tintFromPixels`. Returns undefined for a hash that can't be read.
 */
export function tintColorFromBlurhash(hash: string): string | undefined {
  const main = mainColorFromBlurhash(hash)
  return main && darkenForWhiteText(main)
}

/**
 * Light enough to stay recognizably the color it came from, dark enough
 * for white text to read comfortably on it (about 6.5:1).
 */
const TINT_MAX_LUMINANCE = 0.11

/** How many slices the color wheel is cut into to find the main hue. */
const HUE_BUCKETS = 12
/** Below this saturation, from 0 to 1, a pixel counts as gray. */
const MIN_SATURATION = 0.2

/**
 * A dark tint from an image's pixels (sRGB, 0 to 255), as hex: its main
 * color (see `mainColorFromPixels`), darkened to sit under white text.
 */
export function tintFromPixels(pixels: number[][]): string {
  return darkenForWhiteText(mainColorFromPixels(pixels))
}

/**
 * Darkens a hex color, keeping its proportions, until white text reads
 * comfortably on it. A color that's already dark enough is left as it is.
 */
export function darkenForWhiteText(hex: string): string {
  let color = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  while (luminance(color) > TINT_MAX_LUMINANCE) {
    color = color.map(c => c * 0.93)
  }
  return toHex(color)
}

/**
 * The main color of an image's pixels (sRGB, 0 to 255), as hex. It's the
 * color that covers the most of the image, not a mix of all of them, so a
 * logo of red, green and blue comes out as whichever it has most of rather
 * than a muddy average. Gray, white and black pixels only count when there
 * is no color at all.
 */
export function mainColorFromPixels(pixels: number[][]): string {
  const buckets = Array.from({length: HUE_BUCKETS}, () => ({
    count: 0,
    sum: [0, 0, 0],
  }))
  for (const pixel of pixels) {
    const hue = hueOf(pixel)
    if (hue === undefined) continue
    const bucket = buckets[Math.floor((hue / 360) * HUE_BUCKETS) % HUE_BUCKETS]
    bucket.count++
    pixel.forEach((c, i) => (bucket.sum[i] += c))
  }
  /*
   * A color that straddles two slices would lose to one that sits in the
   * middle of its own, so each slice is scored together with its neighbors.
   */
  const around = (i: number) =>
    [-1, 0, 1].map(d => buckets[(i + d + HUE_BUCKETS) % HUE_BUCKETS])
  const score = (i: number) =>
    around(i).reduce((n, b, k) => n + b.count * (k === 1 ? 1 : 0.5), 0)
  let best = 0
  for (let i = 1; i < HUE_BUCKETS; i++) {
    if (score(i) > score(best)) best = i
  }
  const main = score(best) > 0 ? around(best) : undefined
  const count = main
    ? main.reduce((n, b) => n + b.count, 0)
    : pixels.length || 1
  const color = [0, 1, 2].map(
    i =>
      (main
        ? main.reduce((n, b) => n + b.sum[i], 0)
        : pixels.reduce((n, p) => n + p[i], 0)) / count,
  )
  return toHex(color)
}

/** Hue in degrees, or undefined for a pixel too gray or dark to have one. */
function hueOf([r, g, b]: number[]) {
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  if (max < 40 || delta / max < MIN_SATURATION) return undefined
  const hue =
    max === r
      ? ((g - b) / delta) % 6
      : max === g
        ? (b - r) / delta + 2
        : (r - g) / delta + 4
  return (hue * 60 + 360) % 360
}

function luminance([r, g, b]: number[]) {
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  )
}

function toHex(color: number[]) {
  return (
    '#' +
    color
      .map(c =>
        Math.round(Math.max(0, Math.min(255, c)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
