import {
  type ActivityFeedRow,
  mixActivityFeed,
  type RecommendedItem,
  seededRandom,
} from '#/screens/Atmosphere/ActivityTab/data/mix'
import {type ActivityRow} from '#/screens/Atmosphere/ActivityTab/data/rows'

const activityBy = (actor: string, uri: string) =>
  ({
    kind: 'card',
    key: uri,
    actors: [{did: actor}],
    content: {type: 'article', view: {uri}},
  }) as unknown as ActivityRow

/** Activity from one person. */
const activity = (uri: string) => activityBy('did:plc:alice', uri)

const recommendation = (uri: string) =>
  ({reqId: 'req', content: {type: 'article', view: {uri}}}) as RecommendedItem

const describeRows = (rows: ActivityFeedRow[]) =>
  rows.map(row => {
    switch (row.kind) {
      case 'activity':
        return row.row.key
      case 'recommended':
        return `${row.eyebrow ? 'mixed' : 'tail'}:${row.item.content.view.uri}`
      case 'recommendedHeader':
        return row.caughtUp ? 'header:caughtUp' : 'header'
      case 'interstitial':
        return `interstitial:${row.interstitial.key}`
    }
  })

const recommendations = ['r1', 'r2', 'r3', 'r4'].map(recommendation)
/** Always 3 activity rows apart, with activity from one person (1 to 3). */
const random = () => 0.7

/** Activity from four people, so gaps are 3 to 6 rows. */
const fourPeople = (count: number) =>
  Array.from({length: count}, (_, i) =>
    activityBy(`did:plc:${i % 4}`, `a${i + 1}`),
  )

describe('mixActivityFeed', () => {
  it('mixes recommendations into activity, skipping ones already shown', () => {
    const {pages} = mixActivityFeed({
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
    const before = mixActivityFeed({
      activityPages: first,
      recommendations,
      isLastPage: false,
      random,
    })
    const after = mixActivityFeed({
      activityPages: [...first, ['a5', 'a6', 'a7'].map(activity)],
      recommendations,
      isLastPage: false,
      random,
    })
    expect(after.pages[0]).toEqual(before.pages[0])
    expect(describeRows(after.pages[1])).toEqual(['a5', 'a6', 'mixed:r2', 'a7'])
  })

  it('follows the end of activity with the remaining recommendations', () => {
    const {pages, recommendedItems} = mixActivityFeed({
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
    const {pages} = mixActivityFeed({
      activityPages: [[]],
      recommendations: recommendations.slice(0, 2),
      isLastPage: true,
      random,
    })
    expect(describeRows(pages[0])).toEqual(['header', 'tail:r1', 'tail:r2'])
  })

  it('places interstitials at fixed slots', () => {
    const {pages} = mixActivityFeed({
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
    const {pages} = mixActivityFeed({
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
    const gaps = [0, 0, 0, 0.3]
    const {pages} = mixActivityFeed({
      activityPages: [fourPeople(15)],
      recommendations: ['r1', 'r2', 'r3', 'r4', 'r5'].map(recommendation),
      interstitials: [
        {key: 'apps', type: 'featuredApps'},
        {key: 'publications', type: 'recommendedPublications'},
      ],
      isLastPage: false,
      random: () => gaps.shift() ?? 0,
    })
    const rows = describeRows(pages[0])
    expect(rows.slice(rows.indexOf('mixed:r4'))).toEqual([
      'mixed:r4',
      'a14',
      'interstitial:publications',
      'a15',
    ])
  })

  it('never places a mixed-in recommendation right after an interstitial', () => {
    // Gaps of 3, 3, 3 then 5 put the fourth recommendation after the 17th row.
    const gaps = [0, 0, 0, 0.6]
    const {pages} = mixActivityFeed({
      activityPages: [fourPeople(15)],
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

  it.each([
    [1, 1, 3],
    [3, 1, 3],
    [4, 3, 6],
    [10, 3, 6],
    [11, 8, 12],
  ])(
    'spaces recommendations for %i actor(s) %i to %i activity rows apart, repeatably',
    (actorCount, min, max) => {
      const mix = () =>
        mixActivityFeed({
          activityPages: [
            Array.from({length: 400}, (_, i) =>
              activityBy(`did:plc:${i % actorCount}`, `a${i}`),
            ),
          ],
          recommendations: Array.from({length: 80}, (_, i) =>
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
      expect(gaps.length).toBeGreaterThan(25)
      expect(Math.min(...gaps)).toBe(min)
      expect(Math.max(...gaps)).toBe(max)
      expect(mix()).toEqual(rows)
    },
  )

  it('counts people through the latest page, keeping earlier pages', () => {
    const firstPage = Array.from({length: 12}, (_, i) => activity(`a${i}`))
    const secondPage = Array.from({length: 15}, (_, i) =>
      activityBy(`did:plc:${i}`, `b${i}`),
    )
    const before = mixActivityFeed({
      activityPages: [firstPage],
      recommendations: Array.from({length: 10}, (_, i) =>
        recommendation(`r${i}`),
      ),
      isLastPage: false,
      random,
    })
    const after = mixActivityFeed({
      activityPages: [firstPage, secondPage],
      recommendations: Array.from({length: 10}, (_, i) =>
        recommendation(`r${i}`),
      ),
      isLastPage: false,
      random,
    })
    expect(after.pages[0]).toEqual(before.pages[0])
    // One person on the first page, then 16 people: gaps of 3, then 11.
    expect(describeRows(after.pages[1])).toEqual([
      'b0',
      'b1',
      'b2',
      'mixed:r4',
      'b3',
      'b4',
      'b5',
      'b6',
      'b7',
      'b8',
      'b9',
      'b10',
      'b11',
      'b12',
      'b13',
      'mixed:r5',
      'b14',
    ])
  })
})
