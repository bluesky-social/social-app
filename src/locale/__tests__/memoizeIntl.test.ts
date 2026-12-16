import '@formatjs/intl-pluralrules/polyfill-force.js'
import '@formatjs/intl-numberformat/polyfill-force.js'
import '@formatjs/intl-pluralrules/locale-data/en.js'
import '@formatjs/intl-pluralrules/locale-data/ne.js'
import '@formatjs/intl-pluralrules/locale-data/ar.js'
import '@formatjs/intl-pluralrules/locale-data/ja.js'
import '@formatjs/intl-pluralrules/locale-data/pt.js'
import '@formatjs/intl-numberformat/locale-data/en.js'
import '@formatjs/intl-numberformat/locale-data/ne.js'
import '@formatjs/intl-numberformat/locale-data/ar.js'
import '@formatjs/intl-numberformat/locale-data/ja.js'
import '@formatjs/intl-numberformat/locale-data/pt.js'

import {beforeAll, describe, expect, test} from '@jest/globals'

import {
  MAX_ENTRIES_PER_INSTANCE,
  memoizeIntlPolyfills,
  memoizeNumberFormat,
  memoizePluralRules,
} from '#/locale/memoizeIntl'

const LOCALES = ['en-US', 'ne', 'ar', 'ja', 'pt-BR']

const NUMBER_OPTIONS: Intl.NumberFormatOptions[] = [
  {},
  {notation: 'compact', maximumFractionDigits: 1, roundingMode: 'trunc'},
  {notation: 'compact', maximumFractionDigits: 0, roundingMode: 'trunc'},
  {style: 'percent'},
  {minimumFractionDigits: 2},
]

const NUMBERS = [
  0, 1, 2, 3, 5, 10, 11, 21, 101, 999, 1000, 1234, 9999, 10_000, 12_345, 99_999,
  100_000, 999_999, 1_000_000, 1_500_000, 1_234_567_890, 0.5, 1.25, -1, -1234,
  1e21,
]

const ODD_INPUTS: unknown[] = [
  NaN,
  -0,
  Infinity,
  -Infinity,
  12_345n,
  '1234',
  '1.50',
  '-0',
  '',
]

const pluralRulesProto = Intl.PluralRules.prototype as Intl.PluralRules

let rawFormat: (nf: Intl.NumberFormat) => (value: unknown) => string
let rawSelect: (pr: Intl.PluralRules, value: unknown) => Intl.LDMLPluralRule

beforeAll(() => {
  const getFormat = Object.getOwnPropertyDescriptor(
    Intl.NumberFormat.prototype,
    'format',
  )!.get!
  const select = pluralRulesProto.select
  rawFormat = nf => getFormat.call(nf)
  rawSelect = (pr, value) => select.call(pr, value as number)
  memoizeIntlPolyfills()
})

describe('memoized NumberFormat', () => {
  test('matches the unmemoized polyfill', () => {
    for (const locale of LOCALES) {
      for (const options of NUMBER_OPTIONS) {
        const memoized = new Intl.NumberFormat(locale, options)
        const reference = rawFormat(new Intl.NumberFormat(locale, options))
        for (const pass of [1, 2]) {
          for (const value of [...NUMBERS, ...ODD_INPUTS]) {
            expect({
              locale,
              options,
              value,
              pass,
              out: memoized.format(value as number),
            }).toEqual({locale, options, value, pass, out: reference(value)})
          }
        }
      }
    }
  })

  test('keeps -0 apart from 0', () => {
    const nf = new Intl.NumberFormat('en-US')
    expect(nf.format(0)).toBe('0')
    expect(nf.format(-0)).toBe('-0')
    expect(nf.format(0)).toBe('0')
  })

  test('caches per instance', () => {
    const compact = new Intl.NumberFormat('en-US', {notation: 'compact'})
    const plain = new Intl.NumberFormat('en-US')
    const nepali = new Intl.NumberFormat('ne')
    expect(compact.format(12_345)).toBe('12K')
    expect(plain.format(12_345)).toBe('12,345')
    expect(nepali.format(12_345)).toBe('१२,३४५')
    expect(compact.format(12_345)).toBe('12K')
    expect(plain.format(12_345)).toBe('12,345')
  })

  test('format is a stable, detachable function', () => {
    const nf = new Intl.NumberFormat('en-US')
    const format = nf.format
    expect(nf.format).toBe(format)
    expect(format(1234)).toBe('1,234')
    expect([1, 1000].map(nf.format)).toEqual(['1', '1,000'])
    expect(format.name).toBe('')
    expect(format.length).toBe(1)
    expect(new Intl.NumberFormat('en-US').format).not.toBe(format)
  })

  test('rejects incompatible receivers', () => {
    const getFormat = Object.getOwnPropertyDescriptor(
      Intl.NumberFormat.prototype,
      'format',
    )!.get!
    expect(() => getFormat.call({})).toThrow(TypeError)
    expect(() => getFormat.call(undefined)).toThrow(TypeError)
  })

  test('installing twice does not wrap twice', () => {
    const before = Object.getOwnPropertyDescriptor(
      Intl.NumberFormat.prototype,
      'format',
    )!.get
    memoizeIntlPolyfills()
    expect(
      Object.getOwnPropertyDescriptor(Intl.NumberFormat.prototype, 'format')!
        .get,
    ).toBe(before)
  })
})

describe('memoized PluralRules', () => {
  test('matches the unmemoized polyfill', () => {
    for (const locale of LOCALES) {
      for (const type of ['cardinal', 'ordinal'] as const) {
        const memoized = new Intl.PluralRules(locale, {type})
        const reference = new Intl.PluralRules(locale, {type})
        for (const pass of [1, 2]) {
          for (const value of [...NUMBERS, ...ODD_INPUTS]) {
            expect({
              locale,
              type,
              value,
              pass,
              out: memoized.select(value as number),
            }).toEqual({
              locale,
              type,
              value,
              pass,
              out: rawSelect(reference, value),
            })
          }
        }
      }
    }
  })

  test('caches per instance', () => {
    const cardinal = new Intl.PluralRules('en-US')
    const ordinal = new Intl.PluralRules('en-US', {type: 'ordinal'})
    const arabic = new Intl.PluralRules('ar')
    expect(cardinal.select(2)).toBe('other')
    expect(ordinal.select(2)).toBe('two')
    expect(arabic.select(2)).toBe('two')
    expect(arabic.select(3)).toBe('few')
    expect(cardinal.select(2)).toBe('other')
    expect(ordinal.select(2)).toBe('two')
  })

  test('rejects incompatible receivers', () => {
    const select = pluralRulesProto.select
    expect(() => select.call({}, 1)).toThrow(TypeError)
    expect(() => select.call({}, NaN)).toThrow(TypeError)
  })

  test('keeps the method shape', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      Intl.PluralRules.prototype,
      'select',
    )!
    expect(descriptor.enumerable).toBe(false)
    expect(descriptor.writable).toBe(true)
    expect(descriptor.configurable).toBe(true)
    expect(pluralRulesProto.select.name).toBe('select')
  })
})

describe('cache size', () => {
  function countingNumberFormat() {
    class FakeNumberFormat {
      calls = 0
      bound?: (value: unknown) => string
      get format() {
        this.bound ??= value => {
          this.calls++
          return String(value)
        }
        return this.bound
      }
    }
    memoizeNumberFormat(FakeNumberFormat as unknown as typeof Intl.NumberFormat)
    return new FakeNumberFormat()
  }

  test('NumberFormat cache is bounded', () => {
    const nf = countingNumberFormat()
    for (let i = 0; i < MAX_ENTRIES_PER_INSTANCE; i++) nf.format(i)
    expect(nf.calls).toBe(MAX_ENTRIES_PER_INSTANCE)
    for (let i = 0; i < MAX_ENTRIES_PER_INSTANCE; i++) nf.format(i)
    expect(nf.calls).toBe(MAX_ENTRIES_PER_INSTANCE)
    // Overflow clears the cache, so 0 has to be computed again
    nf.format(MAX_ENTRIES_PER_INSTANCE)
    nf.format(0)
    expect(nf.calls).toBe(MAX_ENTRIES_PER_INSTANCE + 2)
  })

  test('uncacheable inputs are never cached', () => {
    const nf = countingNumberFormat()
    for (const value of [
      NaN,
      NaN,
      -0,
      -0,
      Infinity,
      Infinity,
      1n,
      1n,
      '1',
      '1',
    ]) {
      nf.format(value)
    }
    expect(nf.calls).toBe(10)
  })

  test('PluralRules cache is bounded', () => {
    class FakePluralRules {
      calls = 0
      select(value: number) {
        this.calls++
        return value === 1 ? 'one' : 'other'
      }
    }
    memoizePluralRules(FakePluralRules as unknown as typeof Intl.PluralRules)
    const pr = new FakePluralRules()
    // The first call validates the receiver and isn't cached
    pr.select(0)
    pr.calls = 0
    for (let i = 0; i < MAX_ENTRIES_PER_INSTANCE; i++) pr.select(i)
    for (let i = 0; i < MAX_ENTRIES_PER_INSTANCE; i++) pr.select(i)
    expect(pr.calls).toBe(MAX_ENTRIES_PER_INSTANCE)
    pr.select(MAX_ENTRIES_PER_INSTANCE)
    pr.select(0)
    expect(pr.calls).toBe(MAX_ENTRIES_PER_INSTANCE + 2)
  })
})
