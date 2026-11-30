import {type ActivityRow} from '#/screens/Atmosphere/ActivityTab/rows'
import {type ForYouItem} from '#/screens/Atmosphere/ForYouTab/useAtmosphereRecommendedActivityQuery'
import {type CombinedRow, mixCombinedPages, seededRandom} from '../mix'

const activity = (uri: string) =>
  ({
    kind: 'card',
    key: uri,
    content: {type: 'article', view: {uri}},
  }) as unknown as ActivityRow

const datedActivity = (uri: string, indexedAt: string) =>
  ({...activity(uri), indexedAt}) as ActivityRow

const recommendation = (uri: string) =>
  ({reqId: 'req', content: {type: 'article', view: {uri}}}) as ForYouItem

const describeRows = (rows: CombinedRow[]) =>
  rows.map(row => {
    switch (row.kind) {
      case 'activity':
        return row.row.key
      case 'dateHeader':
        return `date:${row.bucket}`
      case 'recommended':
        return `${row.eyebrow ? 'mixed' : 'tail'}:${row.item.content.view.uri}`
      case 'recommendedHeader':
        return row.caughtUp ? 'header:caughtUp' : 'header'
      case 'interstitial':
        return `interstitial:${row.interstitial.key}`
    }
  })

const recommendations = ['r1', 'r2', 'r3', 'r4'].map(recommendation)
/** Always the shortest gap, 3 activity rows. */
const random = () => 0

describe('mixCombinedPages', () => {
  it('mixes recommendations into activity, skipping ones already shown', () => {
    const {pages} = mixCombinedPages({
      activityPages: [['a1', 'a2', 'r2', 'a3', 'a4', 'a5', 'a6'].map(activity)],
      recommendations,
      isLastPage: false,
      random,
    })
    expect(describeRows(pages[0])).toEqual([
      'a1',
      'a2',
      'r2',
      'mixed:r1',
      'a3',
      'a4',
      'a5',
      'mixed:r3',
      'a6',
    ])
  })

  it('keeps earlier pages unchanged when another page loads', () => {
    const first = [['a1', 'a2', 'a3', 'a4'].map(activity)]
    const before = mixCombinedPages({
      activityPages: first,
      recommendations,
      isLastPage: false,
      random,
    })
    const after = mixCombinedPages({
      activityPages: [...first, ['a5', 'a6', 'a7'].map(activity)],
      recommendations,
      isLastPage: false,
      random,
    })
    expect(after.pages[0]).toEqual(before.pages[0])
    expect(describeRows(after.pages[1])).toEqual(['a5', 'a6', 'mixed:r2', 'a7'])
  })

  it('follows the end of activity with the remaining recommendations', () => {
    const {pages, recommendedItems} = mixCombinedPages({
      activityPages: [['a1', 'a2', 'a3', 'a4'].map(activity)],
      recommendations,
      isLastPage: true,
      random,
    })
    expect(describeRows(pages[0])).toEqual([
      'a1',
      'a2',
      'a3',
      'mixed:r1',
      'a4',
      'header:caughtUp',
      'tail:r2',
      'tail:r3',
      'tail:r4',
    ])
    expect(recommendedItems).toEqual(recommendations)
  })

  it('shows only recommendations without activity', () => {
    const {pages} = mixCombinedPages({
      activityPages: [[]],
      recommendations: recommendations.slice(0, 2),
      isLastPage: true,
      random,
    })
    expect(describeRows(pages[0])).toEqual(['header', 'tail:r1', 'tail:r2'])
  })

  it('places interstitials at fixed slots', () => {
    const {pages} = mixCombinedPages({
      activityPages: [['a1', 'a2', 'a3', 'a4'].map(activity)],
      recommendations: [],
      interstitials: [{key: 'apps', type: 'featuredApps'}],
      isLastPage: false,
      random,
    })
    expect(describeRows(pages[0])).toEqual([
      'a1',
      'a2',
      'interstitial:apps',
      'a3',
      'a4',
    ])
  })

  it('never places an interstitial right under a header', () => {
    const {pages} = mixCombinedPages({
      activityPages: [['a1'].map(activity)],
      recommendations: recommendations.slice(0, 2),
      interstitials: [{key: 'apps', type: 'featuredApps'}],
      isLastPage: true,
      random,
    })
    expect(describeRows(pages[0])).toEqual([
      'a1',
      'header:caughtUp',
      'tail:r1',
      'interstitial:apps',
      'tail:r2',
    ])
  })

  it('never places an interstitial right after a mixed-in recommendation', () => {
    // Gaps of 3, 3, 3 then 4 put the fourth recommendation on the 17th row.
    const gaps = [0, 0, 0, 0.125]
    const {pages} = mixCombinedPages({
      activityPages: [
        Array.from({length: 15}, (_, i) => activity(`a${i + 1}`)),
      ],
      recommendations: ['r1', 'r2', 'r3', 'r4', 'r5'].map(recommendation),
      interstitials: [
        {key: 'apps', type: 'featuredApps'},
        {key: 'photos', type: 'recommendedPhotos'},
      ],
      isLastPage: false,
      random: () => gaps.shift() ?? 0,
    })
    const rows = describeRows(pages[0])
    expect(rows.slice(rows.indexOf('mixed:r4'))).toEqual([
      'mixed:r4',
      'a14',
      'interstitial:photos',
      'a15',
    ])
  })

  it('never places a mixed-in recommendation right after an interstitial', () => {
    // Gaps of 3, 3, 3 then 5 put the fourth recommendation after the 17th row.
    const gaps = [0, 0, 0, 0.25]
    const {pages} = mixCombinedPages({
      activityPages: [
        Array.from({length: 15}, (_, i) => activity(`a${i + 1}`)),
      ],
      recommendations: ['r1', 'r2', 'r3', 'r4', 'r5'].map(recommendation),
      interstitials: [
        {key: 'apps', type: 'featuredApps'},
        {key: 'publications', type: 'recommendedPublications'},
      ],
      isLastPage: false,
      random: () => gaps.shift() ?? 0,
    })
    const rows = describeRows(pages[0])
    expect(rows.slice(rows.indexOf('a14'))).toEqual([
      'a14',
      'interstitial:publications',
      'a15',
      'mixed:r4',
    ])
  })

  it('starts a date section when the day changes, across pages', () => {
    // Local time, like the buckets.
    const now = new Date(2026, 10, 25, 15)
    const at = (day: number, hour = 12) =>
      new Date(2026, 10, day, hour).toISOString()
    const {pages} = mixCombinedPages({
      activityPages: [
        [
          datedActivity('a1', at(25, 14)),
          datedActivity('a2', at(25, 0)),
          datedActivity('a3', at(24, 23)),
        ],
        [
          datedActivity('a4', at(24)),
          datedActivity('a5', at(23)),
          // Out of order, so it stays under Past week.
          datedActivity('a6', at(24)),
          datedActivity('a7', at(19)),
          datedActivity('a8', at(18, 23)),
        ],
      ],
      recommendations,
      isLastPage: false,
      random,
      now,
    })
    expect(pages.map(describeRows)).toEqual([
      ['date:today', 'a1', 'a2', 'date:yesterday', 'a3', 'mixed:r1'],
      [
        'a4',
        'date:pastWeek',
        'a5',
        'a6',
        'mixed:r2',
        'a7',
        'date:earlier',
        'a8',
      ],
    ])
  })

  it('spaces recommendations 3 to 10 activity rows apart, repeatably', () => {
    const mix = () =>
      mixCombinedPages({
        activityPages: [Array.from({length: 200}, (_, i) => activity(`a${i}`))],
        recommendations: Array.from({length: 40}, (_, i) =>
          recommendation(`r${i}`),
        ),
        isLastPage: false,
        random: seededRandom('req'),
      }).pages[0]
    const rows = mix()
    const gaps: number[] = []
    let run = 0
    for (const row of rows) {
      if (row.kind === 'activity') run++
      else if (row.kind === 'recommended') {
        gaps.push(run)
        run = 0
      }
    }
    expect(gaps.length).toBeGreaterThan(15)
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(3)
    expect(Math.max(...gaps)).toBeLessThanOrEqual(10)
    expect(new Set(gaps).size).toBeGreaterThan(3)
    expect(mix()).toEqual(rows)
  })
})
