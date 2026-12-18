import {
  actorGroup,
  eric,
  gallery,
  manton,
  moderationOpts,
  NSID,
  page,
  recordUri,
} from '#/screens/Atmosphere/ActivityTab/__tests__/fixtures'
import {getActivityImpressions} from '#/screens/Atmosphere/ActivityTab/data/metrics'
import {
  type ActivityCardRow,
  toActivityRows,
} from '#/screens/Atmosphere/ActivityTab/data/rows'

function galleryView(rkey: string): ReturnType<typeof gallery> {
  return {
    ...gallery(),
    uri: `https://grain.social/manton/gallery/${rkey}` as const,
    associatedRefs: [{uri: recordUri(manton, NSID.gallery, rkey), cid: 'cid'}],
  }
}

function galleryGroup(count: number): ActivityCardRow {
  const [row] = toActivityRows(
    page([
      actorGroup({
        actor: eric,
        collection: NSID.gallery,
        view: galleryView('0'),
        moreViews: Array.from({length: count - 1}, (_, i) =>
          galleryView(String(i + 1)),
        ),
        count,
      }),
    ]),
    0,
    moderationOpts,
  )
  if (row.kind !== 'card') throw new Error('Expected a card')
  return row
}

describe('getActivityImpressions', () => {
  it('counts the lead and each compact card, with their place in the group', () => {
    // Two extra galleries both show as compact cards.
    const impressions = getActivityImpressions(galleryGroup(3), 3)

    expect(
      impressions.map(({uri, position, activityGroupPosition}) => ({
        uri,
        position,
        activityGroupPosition,
      })),
    ).toEqual(
      ['0', '1', '2'].map((rkey, i) => ({
        uri: recordUri(manton, NSID.gallery, rkey),
        position: 3,
        activityGroupPosition: i,
      })),
    )
  })

  it('gives every card the size of the group’s “more” row, if any', () => {
    const moreCounts = (row: ActivityCardRow) =>
      getActivityImpressions(row, 0).map(
        impression => impression.activityGroupMoreCount,
      )
    // The lead, one compact card, and a row for the other two.
    expect(moreCounts(galleryGroup(4))).toEqual([2, 2])
    expect(moreCounts(galleryGroup(3))).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })

  it('leaves out blurred cards', () => {
    const row = galleryGroup(3)
    const blurred = {
      ...row,
      groupItems: row.groupItems?.map((item, i) =>
        i === 1
          ? {
              ...item,
              moderation: {
                ...item.moderation,
                blur: true,
              } as typeof item.moderation,
            }
          : item,
      ),
    }
    expect(
      getActivityImpressions(blurred, 0).map(
        impression => impression.activityGroupPosition,
      ),
    ).toEqual([0, 2])
  })

  it('has no group position outside a group', () => {
    const [impression] = getActivityImpressions(
      {...galleryGroup(2), groupItems: undefined},
      0,
    )
    expect(impression.activityGroupPosition).toBeUndefined()
  })
})
