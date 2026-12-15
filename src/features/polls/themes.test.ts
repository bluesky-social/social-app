import {
  contrastRatio,
  POLL_THEME_COLORS,
  POLL_THEMES,
  withContrast,
} from '#/features/polls/themes'

describe('withContrast', () => {
  it('keeps a color that already passes', () => {
    expect(withContrast('#000000', '#ffffff')).toBe('#000000')
  })

  it.each(['#EFF2F6', '#222E3F', '#19222E'])(
    'reaches 4.5:1 for every theme on %s',
    bg => {
      for (const theme of POLL_THEMES) {
        const {icon, bright} = POLL_THEME_COLORS[theme]
        for (const color of [icon, bright]) {
          expect(
            contrastRatio(withContrast(color, bg), bg),
          ).toBeGreaterThanOrEqual(4.5)
        }
      }
    },
  )
})
