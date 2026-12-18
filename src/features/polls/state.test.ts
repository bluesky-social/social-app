import {
  DAY,
  hasPollEndPassed,
  isPollValid,
  POLL_DEFAULT_DURATION,
  type PollDraft,
} from '#/features/polls/state'

function poll(...texts: string[]): PollDraft {
  return {
    options: texts.map((text, i) => ({id: String(i), text})),
    end: {duration: POLL_DEFAULT_DURATION},
    theme: 'default',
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

describe('hasPollEndPassed', () => {
  const now = Date.parse('2026-12-15T12:00:00Z')

  it('never passes for a duration', () => {
    expect(hasPollEndPassed({duration: DAY}, now)).toBe(false)
  })

  it('passes at or after a custom end time', () => {
    expect(hasPollEndPassed({endsAt: '2026-12-15T11:59:00Z'}, now)).toBe(true)
    expect(hasPollEndPassed({endsAt: '2026-12-15T12:00:00Z'}, now)).toBe(true)
    expect(hasPollEndPassed({endsAt: '2026-12-15T12:01:00Z'}, now)).toBe(false)
  })
})
