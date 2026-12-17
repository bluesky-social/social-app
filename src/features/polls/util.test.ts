import {describe, expect, it} from '@jest/globals'

import {getVotePercents} from '#/features/polls/util'

describe('getVotePercents', () => {
  it('totals 100 where plain rounding would not', () => {
    expect(getVotePercents([1, 1, 1])).toEqual([34, 33, 33])
    expect(getVotePercents([1, 1, 1, 1, 1, 1, 1])).toEqual([
      15, 15, 14, 14, 14, 14, 14,
    ])
  })

  it('gives the extra points to the largest remainders', () => {
    expect(getVotePercents([2, 7, 3])).toEqual([17, 58, 25])
  })

  it('returns zeros when there are no votes', () => {
    expect(getVotePercents([0, 0])).toEqual([0, 0])
  })
})
