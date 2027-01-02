import {describe, expect, it, jest} from '@jest/globals'
import {setupI18n} from '@lingui/core'

import {cachedFormat} from '#/locale/cachedFormat'
import {formatCount} from '#/view/com/util/numeric/format'

function createI18n(locale = 'en') {
  return setupI18n({locale, messages: {[locale]: {}}})
}

describe('cachedFormat', () => {
  it('formats each key once', () => {
    const i18n = createI18n()
    const format = jest.fn(() => 'a')
    expect(cachedFormat(i18n, 'key', format)).toBe('a')
    expect(cachedFormat(i18n, 'key', format)).toBe('a')
    expect(format).toHaveBeenCalledTimes(1)
    expect(cachedFormat(i18n, 'other', () => 'b')).toBe('b')
  })

  it('keeps separate caches per i18n instance', () => {
    const a = createI18n()
    const b = createI18n()
    expect(cachedFormat(a, 'key', () => 'a')).toBe('a')
    expect(cachedFormat(b, 'key', () => 'b')).toBe('b')
  })

  it('reformats after the locale changes', () => {
    const i18n = createI18n()
    expect(formatCount(i18n, 1234)).toBe('1.2K')
    i18n.loadAndActivate({locale: 'fa', messages: {}})
    expect(formatCount(i18n, 1234)).toBe(
      new Intl.NumberFormat(['fa', 'en'], {
        notation: 'compact',
        maximumFractionDigits: 1,
        roundingMode: 'trunc',
      }).format(1234),
    )
    expect(formatCount(i18n, 1234)).not.toBe('1.2K')
    i18n.activate('en')
    expect(formatCount(i18n, 1234)).toBe('1.2K')
  })

  it('reformats after a catalog loads', () => {
    const i18n = createI18n()
    let value = 'a'
    expect(cachedFormat(i18n, 'key', () => value)).toBe('a')
    value = 'b'
    i18n.load('en', {})
    expect(cachedFormat(i18n, 'key', () => value)).toBe('b')
  })

  it('drops the oldest entries when full', () => {
    const i18n = createI18n()
    for (let i = 0; i < 2001; i++) {
      cachedFormat(i18n, String(i), () => String(i))
    }
    const format = jest.fn(() => 'x')
    expect(cachedFormat(i18n, '2000', format)).toBe('2000')
    expect(cachedFormat(i18n, '1', format)).toBe('1')
    expect(format).not.toHaveBeenCalled()
    expect(cachedFormat(i18n, '0', format)).toBe('x')
  })
})
