import {contrastRatio} from '#/alf/util/colorGeneration'
import {type app} from '#/lexicons'
import {getPublicationCardTheme, toDeepTone} from '../cardTheme'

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
