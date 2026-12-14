import {Children, isValidElement} from 'react'
import {UITextView} from '@bsky.app/react-native-uitextview'
import {describe, expect, it} from '@jest/globals'
import createEmojiRegex from 'emoji-regex'

import {renderChildrenWithEmoji} from '#/alf/typography'

jest.mock('#/env', () => ({__esModule: true, IS_IOS: true, IS_NATIVE: true}))
jest.mock('#/alf', () => ({
  atoms: {},
  applyFonts: jest.fn(),
  flatten: jest.fn(),
}))
jest.mock('@bsky.app/react-native-uitextview', () => ({
  UITextView: 'UITextView',
}))

const EMOJI = createEmojiRegex()

/**
 * `renderChildrenWithEmoji` before it skipped strings that can't contain
 * emoji, to check that the fast path doesn't change the output.
 */
function reference(children: React.ReactNode) {
  return Children.map(children, child => {
    if (typeof child !== 'string') return child
    const emojis = child.match(EMOJI)
    if (emojis === null) return child
    return child.split(EMOJI).map((stringPart, index) => [
      stringPart,
      emojis[index] ? (
        <UITextView style={[undefined, {fontFamily: 'System'}]} key={index}>
          {emojis[index]}
        </UITextView>
      ) : null,
    ])
  })
}

function render(children: React.ReactNode) {
  return renderChildrenWithEmoji(children, {}, true)
}

function emojiParts(children: React.ReactNode) {
  return (Children.toArray(children) as React.ReactNode[])
    .filter(isValidElement)
    .map(el => (el.props as {children: string}).children)
}

const SAMPLES = [
  '',
  'hello world',
  ' @alice.bsky.social',
  '‪Alice Smith‬',
  '“quoted” – café, مرحبا, привет',
  '#1 and *2 and 0-9',
  'hi \u{1F44B}',
  '© 2026 ®',
  'keycap #️⃣ and 1️⃣',
  'flag \u{1F1EC}\u{1F1E7}',
  'family \u{1F468}‍\u{1F469}‍\u{1F467}',
  'skin \u{1F44D}\u{1F3FD}',
  '❤️ and ™',
  '日本語のテキスト',
  '日本 \u{1F5FE}',
]

describe('renderChildrenWithEmoji', () => {
  it('matches the reference for single strings', () => {
    for (const sample of SAMPLES) {
      expect(render(sample)).toEqual(reference(sample))
    }
  })

  it('matches the reference for mixed children', () => {
    const children = [
      ...SAMPLES,
      null,
      undefined,
      false,
      <UITextView key="el" testID="nested" />,
    ]
    expect(render(children)).toEqual(reference(children))
  })

  it('matches the reference for every code unit below U+203C', () => {
    for (let code = 0; code < 0x203c; code++) {
      const char = String.fromCharCode(code)
      for (const text of [char, `${char}️`, `${char}‍${char}`, `#${char}`]) {
        expect(render(text)).toEqual(reference(text))
      }
    }
  })

  it('splits out emoji', () => {
    expect(emojiParts(render('hi \u{1F44B} there ©'))).toEqual([
      '\u{1F44B}',
      '©',
    ])
    expect(emojiParts(render(['a', 'b \u{1F1EC}\u{1F1E7}']))).toEqual([
      '\u{1F1EC}\u{1F1E7}',
    ])
  })

  it('wraps a lone string like Children.map does', () => {
    expect(render('hello')).toEqual(['hello'])
  })

  it('leaves children alone when emoji is off', () => {
    expect(renderChildrenWithEmoji('hi \u{1F44B}', {}, false)).toBe(
      'hi \u{1F44B}',
    )
  })
})
