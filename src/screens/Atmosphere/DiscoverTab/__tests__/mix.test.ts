import {
  type DiscoverFeedInterstitial,
  type DiscoverFeedRow,
  mixDiscoverFeed,
  type RecommendedItem,
} from '../mix'

const recommendation = (uri: string) =>
  ({reqId: 'req', content: {type: 'article', view: {uri}}}) as RecommendedItem

const recommendations = (count: number) =>
  Array.from({length: count}, (_, i) => recommendation(`r${i + 1}`))

const interstitials: DiscoverFeedInterstitial[] = [
  {key: 'apps', type: 'featuredApps'},
  {key: 'publications', type: 'recommendedPublications'},
]

const describeRows = (rows: DiscoverFeedRow[]) =>
  rows.map(row =>
    row.kind === 'recommended'
      ? row.item.content.view.uri
      : `interstitial:${row.interstitial.key}`,
  )

describe('mixDiscoverFeed', () => {
  it('places the first interstitial after 2 rows and the next 15 rows later', () => {
    const rows = describeRows(
      mixDiscoverFeed({recommendations: recommendations(20), interstitials}),
    )
    expect(rows.indexOf('interstitial:apps')).toBe(2)
    expect(rows.slice(0, 3)).toEqual(['r1', 'r2', 'interstitial:apps'])
    // 17 content rows and one interstitial come before the second.
    expect(rows.indexOf('interstitial:publications')).toBe(18)
    expect(rows.slice(17, 20)).toEqual([
      'r17',
      'interstitial:publications',
      'r18',
    ])
    expect(rows).toHaveLength(22)
  })

  it('keeps recommendation order and numbers their positions', () => {
    const rows = mixDiscoverFeed({
      recommendations: recommendations(4),
      interstitials,
    })
    const recommended = rows.filter(row => row.kind === 'recommended')
    expect(
      recommended.map(row =>
        row.kind === 'recommended' ? row.recommendationPosition : -1,
      ),
    ).toEqual([0, 1, 2, 3])
    expect(new Set(rows.map(row => row.key)).size).toBe(rows.length)
  })

  it('never places an interstitial first or as the only row', () => {
    expect(mixDiscoverFeed({recommendations: [], interstitials})).toEqual([])
    expect(
      describeRows(
        mixDiscoverFeed({recommendations: recommendations(1), interstitials}),
      ),
    ).toEqual(['r1'])
  })

  it('does not end on an interstitial with nothing after it', () => {
    expect(
      describeRows(
        mixDiscoverFeed({recommendations: recommendations(2), interstitials}),
      ),
    ).toEqual(['r1', 'r2'])
    expect(
      describeRows(
        mixDiscoverFeed({recommendations: recommendations(3), interstitials}),
      ),
    ).toEqual(['r1', 'r2', 'interstitial:apps', 'r3'])
  })

  it('places no more interstitials than it is given', () => {
    const rows = describeRows(
      mixDiscoverFeed({
        recommendations: recommendations(40),
        interstitials: interstitials.slice(0, 1),
      }),
    )
    expect(rows.filter(row => row.startsWith('interstitial:'))).toEqual([
      'interstitial:apps',
    ])
  })
})
