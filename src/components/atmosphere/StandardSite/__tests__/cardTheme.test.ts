import {contrastRatio} from '#/alf/util/colorGeneration'
import {type app} from '#/lexicons'
import {
  getImageBodyColor,
  getLogoCardTheme,
  getPublicationCardTheme,
  toDeepTone,
} from '../cardTheme'

const view = (
  accent: string,
  accentForeground: string,
): app.bsky.embed.external.ViewArticlePublication => ({
  uri: 'https://example.com',
  title: 'Publication',
  description: '',
  theme: {accent, accentForeground},
})

const channels = (hex: string) =>
  [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

it('leaves a color that is not loud as published', () => {
  expect(toDeepTone('#2a2a2a')).toBe('#2a2a2a')
  expect(toDeepTone('#8d7556')).toBe('#8d7556')
  expect(getPublicationCardTheme(view('#2a2a2a', '#ffffff'))).toEqual({
    accent: '#2a2a2a',
    accentForeground: '#ffffff',
  })
})

it('leaves yellows as published, since a deep yellow is a brown', () => {
  expect(toDeepTone('#e9b308')).toBe('#e9b308')
  expect(toDeepTone('#ffe600')).toBe('#ffe600')
  expect(getPublicationCardTheme(view('#e9b308', '#1a1a1a'))).toEqual({
    accent: '#e9b308',
    accentForeground: '#1a1a1a',
  })
})

it('brings a neon color down to a deep tone of the same hue', () => {
  const [r, g, b] = channels(toDeepTone('#da43f0'))

  /* Still a magenta: red and blue lead, green trails. */
  expect(r).toBeGreaterThan(g)
  expect(b).toBeGreaterThan(g)
  /* Much less vivid and much darker than the original. */
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(120)
  expect(Math.max(r, g, b)).toBeLessThan(160)
})

it('swaps dark text for white when a light, loud color is deepened', () => {
  const theme = getPublicationCardTheme(view('#ff5fd2', '#1a1a1a'))

  expect(theme?.accent).not.toBe('#ff5fd2')
  expect(theme?.accentForeground).toBe('#ffffff')
  expect(
    contrastRatio(theme!.accent, theme!.accentForeground),
  ).toBeGreaterThanOrEqual(4.5)
})

it('keeps the publisher’s text color when it still reads', () => {
  const theme = getPublicationCardTheme(view('#3a2fe0', '#fffbed'))

  expect(theme?.accentForeground).toBe('#fffbed')
})

it('has no colors when the published ones are not legible', () => {
  expect(getPublicationCardTheme(view('#777777', '#888888'))).toBeUndefined()
})

describe('getImageBodyColor', () => {
  it('keeps a near-white edge light, under black text', () => {
    expect(getImageBodyColor('#ecedec')).toEqual({
      color: '#ecedec',
      isLight: true,
    })
  })

  it('keeps an edge that already reads under white text', () => {
    expect(getImageBodyColor('#1a1a1d')).toEqual({
      color: '#1a1a1d',
      isLight: false,
    })
  })

  it.each(['#8f8288', '#a4a5a8', '#6d6d4f', '#8b9798'])(
    'deepens the mid-tone %s until white text reads on it',
    edge => {
      const body = getImageBodyColor(edge)
      expect(body.isLight).toBe(false)
      expect(contrastRatio(body.color, '#ffffff')).toBeGreaterThanOrEqual(4.5)
      /* No darker than it has to be, so it still continues the image. */
      expect(contrastRatio(body.color, '#ffffff')).toBeLessThan(5.5)
    },
  )

  it('keeps the hue of a warm brown', () => {
    const [r, g, b] = channels(getImageBodyColor('#a08060').color)
    expect(r).toBeGreaterThan(g)
    expect(g).toBeGreaterThan(b)
  })
})

describe('getLogoCardTheme', () => {
  it('darkens a logo color for white text', () => {
    const {accent, accentForeground} = getLogoCardTheme('#3a8ee6')
    expect(accentForeground).toBe('#ffffff')
    expect(contrastRatio(accent, '#ffffff')).toBeGreaterThanOrEqual(6)
  })

  it('keeps a light yellow, under dark text in its own hue', () => {
    const {accent, accentForeground} = getLogoCardTheme('#f2c55c')
    expect(accent).toBe('#f2c55c')
    expect(accentForeground).not.toBe('#000000')
    expect(contrastRatio(accent, accentForeground)).toBeGreaterThanOrEqual(4.5)
  })

  it('darkens a yellow that is already deep, like an ochre', () => {
    expect(getLogoCardTheme('#8a6a12').accentForeground).toBe('#ffffff')
  })
})
