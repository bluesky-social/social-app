import {
  bottomColorFromBlurhash,
  darkenForWhiteText,
  mainColorFromPixels,
  tintColorFromBlurhash,
  tintFromPixels,
} from '../blurhash'

const BASE83 =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~'

function encode83(value: number, length: number) {
  let result = ''
  for (let i = 1; i <= length; i++) {
    result += BASE83[Math.floor(value / Math.pow(83, length - i)) % 83]
  }
  return result
}

/** A hash one component wide, from a DC color and quantized AC components. */
function makeHash(dc: number, acs: [number, number, number][] = []) {
  const sizeFlag = acs.length * 9
  return (
    encode83(sizeFlag, 1) +
    // The largest AC range, so a quantized 18 is +1 and 0 is -1.
    encode83(82, 1) +
    encode83(dc, 4) +
    acs.map(([r, g, b]) => encode83(r * 361 + g * 19 + b, 2)).join('')
  )
}

it('reads a flat image as its average color', () => {
  expect(bottomColorFromBlurhash(makeHash(0x336699))).toBe('#336699')
})

it('follows a vertical gradient to its bottom edge', () => {
  /* The first vertical component is positive at the top, negative below. */
  const darkerBelow = bottomColorFromBlurhash(
    makeHash(0x808080, [[12, 12, 12]]),
  )
  const lighterBelow = bottomColorFromBlurhash(makeHash(0x808080, [[6, 6, 6]]))

  expect(parseInt(darkerBelow!.slice(1, 3), 16)).toBeLessThan(0x80)
  expect(parseInt(lighterBelow!.slice(1, 3), 16)).toBeGreaterThan(0x80)
})

it('leaves a neutral component alone', () => {
  expect(bottomColorFromBlurhash(makeHash(0x808080, [[9, 9, 9]]))).toBe(
    '#808080',
  )
})

it.each(['', 'abc', 'L00000', makeHash(0x808080).slice(0, 5) + ' '])(
  'returns undefined for a hash it cannot read: %s',
  hash => {
    expect(bottomColorFromBlurhash(hash)).toBeUndefined()
  },
)

it('tints with the colorful pixels over the grey ones', () => {
  const tint = tintFromPixels([
    [255, 255, 255],
    [255, 255, 255],
    [255, 255, 255],
    [200, 40, 0],
  ])
  const [r, g, b] = [1, 3, 5].map(i => parseInt(tint.slice(i, i + 2), 16))

  expect(r).toBeGreaterThan(g * 1.5)
  expect(g).toBeGreaterThan(b)
})

it('tints with the color that covers the most, not a mix', () => {
  const coral = [255, 90, 95]
  const tint = tintFromPixels([
    ...Array.from({length: 5}, () => coral),
    ...Array.from({length: 3}, () => [40, 220, 60]),
    ...Array.from({length: 3}, () => [60, 130, 255]),
    [0, 0, 0],
  ])
  const [r, g, b] = [1, 3, 5].map(i => parseInt(tint.slice(i, i + 2), 16))

  /* Still coral: the same proportions, only darker. */
  expect(g / r).toBeCloseTo(90 / 255, 1)
  expect(b / r).toBeCloseTo(95 / 255, 1)
})

it('darkens a tint until white text reads on it', () => {
  const tint = tintFromPixels([[255, 255, 255]])
  expect(parseInt(tint.slice(1, 3), 16)).toBeLessThan(0x80)
  /* Already dark, so left as it is. */
  expect(tintFromPixels([[20, 10, 40]])).toBe('#140a28')
})

it('reads the main color as it is, without darkening it', () => {
  const yellow = [242, 197, 92]
  expect(mainColorFromPixels([yellow, yellow, yellow, [110, 170, 60]])).toBe(
    '#f2c55c',
  )
  expect(darkenForWhiteText('#f2c55c')).toBe(
    tintFromPixels([yellow, yellow, yellow, [110, 170, 60]]),
  )
})

it('tints from a hash of any size', () => {
  /* A flat dark hash, 4 by 4, with every AC component neutral. */
  const flat =
    encode83(3 + 3 * 9, 1) +
    encode83(82, 1) +
    encode83(0x140a28, 4) +
    encode83(9 * 361 + 9 * 19 + 9, 2).repeat(15)

  expect(tintColorFromBlurhash(flat)).toBe('#140a28')
  expect(tintColorFromBlurhash(makeHash(0x140a28))).toBe('#140a28')
  expect(tintColorFromBlurhash('nope')).toBeUndefined()
})
