import {
  isPollValid,
  POLL_DEFAULT_DURATION,
  type PollDraft,
} from '#/features/polls/state'

function poll(...texts: string[]): PollDraft {
  return {
    options: texts.map((text, i) => ({id: String(i), text})),
    end: {duration: POLL_DEFAULT_DURATION},
  }
}

describe('isPollValid', () => {
  it('allows duplicate options', () => {
    expect(isPollValid(poll('Yes', 'Yes'))).toBe(true)
  })

  it.each([
    ['empty', ''],
    ['whitespace', '  \n'],
    ['zero-width space', '\u200B'],
    ['zero-width joiner and BOM', '\u200D\uFEFF'],
    ['Hangul filler', '\u3164'],
    ['word joiner and spaces', ' \u2060 '],
  ])('rejects an option that is only %s', (_, text) => {
    expect(isPollValid(poll('Yes', text))).toBe(false)
  })

  it('allows visible text around invisible characters', () => {
    expect(isPollValid(poll('Yes', '\u200BNo\u200B'))).toBe(true)
  })
})
