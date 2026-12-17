import {describe, expect, test} from '@jest/globals'

import {isIMEComposing} from '#/lib/ime'

describe('isIMEComposing', () => {
  test('detects an active composition', () => {
    expect(isIMEComposing({isComposing: true, keyCode: 13})).toBe(true)
  })

  test('detects the Safari confirming keydown after composition ends', () => {
    expect(isIMEComposing({isComposing: false, keyCode: 229})).toBe(true)
  })

  test('recognizes keyCode 229 when isComposing is absent', () => {
    expect(isIMEComposing({keyCode: 229})).toBe(true)
  })

  test.each([
    {isComposing: false, keyCode: 13},
    {key: 'Enter'},
    {key: 'Escape'},
  ])('does not treat an ordinary event as composition: %p', event => {
    expect(isIMEComposing(event)).toBe(false)
  })
})
