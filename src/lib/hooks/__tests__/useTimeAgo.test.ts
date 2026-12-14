import {describe, expect, it} from '@jest/globals'
import {i18n as globalI18n, setupI18n} from '@lingui/core'
import {addDays, subDays, subHours, subMinutes, subSeconds} from 'date-fns'

import {dateDiff, formatDateDiff} from '../useTimeAgo'

const base = new Date('2024-06-17T00:00:00Z')

describe('dateDiff', () => {
  it(`works with numbers`, () => {
    const earlier = subDays(base, 3)
    expect(dateDiff(earlier, Number(base))).toEqual({
      value: 3,
      unit: 'day',
      earlier,
      later: base,
    })
  })
  it(`works with strings`, () => {
    const earlier = subDays(base, 3)
    expect(dateDiff(earlier, base.toString())).toEqual({
      value: 3,
      unit: 'day',
      earlier,
      later: base,
    })
  })
  it(`works with dates`, () => {
    const earlier = subDays(base, 3)
    expect(dateDiff(earlier, base)).toEqual({
      value: 3,
      unit: 'day',
      earlier,
      later: base,
    })
  })

  it(`equal values return now`, () => {
    expect(dateDiff(base, base)).toEqual({
      value: 0,
      unit: 'now',
      earlier: base,
      later: base,
    })
  })
  it(`future dates return now`, () => {
    const earlier = addDays(base, 3)
    expect(dateDiff(earlier, base)).toEqual({
      value: 0,
      unit: 'now',
      earlier,
      later: base,
    })
  })

  it(`values < 5 seconds ago return now`, () => {
    const then = subSeconds(base, 4)
    expect(dateDiff(then, base)).toEqual({
      value: 0,
      unit: 'now',
      earlier: then,
      later: base,
    })
  })
  it(`values >= 5 seconds ago return seconds`, () => {
    const then = subSeconds(base, 5)
    expect(dateDiff(then, base)).toEqual({
      value: 5,
      unit: 'second',
      earlier: then,
      later: base,
    })
  })

  it(`values < 1 min return seconds`, () => {
    const then = subSeconds(base, 59)
    expect(dateDiff(then, base)).toEqual({
      value: 59,
      unit: 'second',
      earlier: then,
      later: base,
    })
  })
  it(`values >= 1 min return minutes`, () => {
    const then = subSeconds(base, 60)
    expect(dateDiff(then, base)).toEqual({
      value: 1,
      unit: 'minute',
      earlier: then,
      later: base,
    })
  })
  it(`minutes round down`, () => {
    const then = subSeconds(base, 119)
    expect(dateDiff(then, base)).toEqual({
      value: 1,
      unit: 'minute',
      earlier: then,
      later: base,
    })
  })

  it(`values < 1 hour return minutes`, () => {
    const then = subMinutes(base, 59)
    expect(dateDiff(then, base)).toEqual({
      value: 59,
      unit: 'minute',
      earlier: then,
      later: base,
    })
  })
  it(`values >= 1 hour return hours`, () => {
    const then = subMinutes(base, 60)
    expect(dateDiff(then, base)).toEqual({
      value: 1,
      unit: 'hour',
      earlier: then,
      later: base,
    })
  })
  it(`hours round down`, () => {
    const then = subMinutes(base, 119)
    expect(dateDiff(then, base)).toEqual({
      value: 1,
      unit: 'hour',
      earlier: then,
      later: base,
    })
  })

  it(`values < 1 day return hours`, () => {
    const then = subHours(base, 23)
    expect(dateDiff(then, base)).toEqual({
      value: 23,
      unit: 'hour',
      earlier: then,
      later: base,
    })
  })
  it(`values >= 1 day return days`, () => {
    const then = subHours(base, 24)
    expect(dateDiff(then, base)).toEqual({
      value: 1,
      unit: 'day',
      earlier: then,
      later: base,
    })
  })
  it(`days round down`, () => {
    const then = subHours(base, 47)
    expect(dateDiff(then, base)).toEqual({
      value: 1,
      unit: 'day',
      earlier: then,
      later: base,
    })
  })

  it(`values < 30 days return days`, () => {
    const then = subDays(base, 29)
    expect(dateDiff(then, base)).toEqual({
      value: 29,
      unit: 'day',
      earlier: then,
      later: base,
    })
  })
  it(`values >= 30 days return months`, () => {
    const then = subDays(base, 30)
    expect(dateDiff(then, base)).toEqual({
      value: 1,
      unit: 'month',
      earlier: then,
      later: base,
    })
  })
  it(`months round down`, () => {
    const then = subDays(base, 59)
    expect(dateDiff(then, base)).toEqual({
      value: 1,
      unit: 'month',
      earlier: then,
      later: base,
    })
  })
  it(`values are rounded by increments of 30`, () => {
    const then = subDays(base, 61)
    expect(dateDiff(then, base)).toEqual({
      value: 2,
      unit: 'month',
      earlier: then,
      later: base,
    })
  })

  it(`values < 360 days return months`, () => {
    const then = subDays(base, 359)
    expect(dateDiff(then, base)).toEqual({
      value: 11,
      unit: 'month',
      earlier: then,
      later: base,
    })
  })
  it(`values >= 360 days return the earlier value`, () => {
    const then = subDays(base, 360)
    expect(dateDiff(then, base)).toEqual({
      value: 12,
      unit: 'month',
      earlier: then,
      later: base,
    })
  })
})

describe('formatDateDiff', () => {
  // A bare plural() macro compiles against the global i18n
  const i18n = globalI18n
  i18n.loadAndActivate({locale: 'en', messages: {}})

  function format(earlier: Date, longFormat = false) {
    return formatDateDiff({
      diff: dateDiff(earlier, base),
      i18n,
      format: longFormat ? 'long' : 'short',
    })
  }

  it('formats short and long forms', () => {
    expect(format(base)).toBe('now')
    expect(format(subSeconds(base, 30))).toBe('30s')
    expect(format(subMinutes(base, 1), true)).toBe('1 minute')
    expect(format(subHours(base, 5))).toBe('5h')
    expect(format(subHours(base, 5), true)).toBe('5 hours')
    expect(format(subDays(base, 3))).toBe('3d')
    expect(format(subDays(base, 60))).toBe('2mo')
    expect(format(subDays(base, 30), true)).toBe('1 month')
    expect(format(subDays(base, 60), true)).toBe('2 months')
  })

  it('formats a date once a year has passed', () => {
    const a = subDays(base, 400)
    const b = subDays(base, 401)
    expect(format(a)).toBe(i18n.date(a))
    expect(format(b)).toBe(i18n.date(b))
    expect(format(a)).not.toBe(format(b))
  })

  it('reformats after the locale changes', () => {
    const i18n = setupI18n({locale: 'en', messages: {en: {}}})
    const diff = dateDiff(subDays(base, 95), base)
    expect(formatDateDiff({diff, i18n})).toBe('3mo')
    i18n.loadAndActivate({locale: 'fa', messages: {}})
    expect(formatDateDiff({diff, i18n})).toBe(
      `${new Intl.NumberFormat(['fa', 'en']).format(3)}mo`,
    )
    expect(formatDateDiff({diff, i18n})).not.toBe('3mo')
  })
})
