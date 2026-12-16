import {
  actorGroup,
  article,
  caelin,
  danielle,
  debbie,
  eric,
  gallery,
  item,
  livestream,
  manton,
  moderationOpts,
  NSID,
  page,
  paul,
  publication,
  recordUri,
  related,
  subjectGroup,
} from '#/screens/Atmosphere/activity/__tests__/fixtures'
import {
  type TimelineEntry,
  toActivityRows,
} from '#/screens/Atmosphere/activity/rows'
import {type app} from '#/lexicons'
import {getAtmospherePublications} from '../exploreData'
import {
  mapExploreProfiles,
  mapTimelinePageProfiles,
  type ProfileMapper,
} from '../mapProfiles'

/** The profiles the mapper visits with this DID. */
function findProfiles(
  did: string,
  walk: (map: ProfileMapper) => unknown,
): unknown[] {
  const found: unknown[] = []
  walk(profile => {
    if (profile.did === did) found.push(profile)
    return profile
  })
  return found
}

/** Stands in for profile shadows: these DIDs come back with `viewer` changed. */
function shadowing(viewers: Record<string, object>): ProfileMapper {
  return profile =>
    viewers[profile.did]
      ? {...profile, viewer: {...profile.viewer, ...viewers[profile.did]}}
      : profile
}

function rowsOf(map: ProfileMapper, ...feed: TimelineEntry[]) {
  return toActivityRows(
    mapTimelinePageProfiles(page(feed), map),
    0,
    moderationOpts,
  )
}

type ExploreData = app.bsky.unspecced.getAtmosphereExploreTab.$OutputBody

function explore(views: {
  articles?: app.bsky.embed.external.ViewArticle[]
  publications?: app.bsky.embed.external.ViewArticlePublication[]
  photos?: app.bsky.embed.external.ViewGallery[]
  livestreams?: app.bsky.embed.external.ViewLivestream[]
}): ExploreData {
  const section = (items: object[] = []) => ({
    items: items.map(view => ({view})),
  })
  return {
    articles: section(views.articles),
    publications: section(views.publications),
    photos: section(views.photos),
    livestreams: section(views.livestreams),
    apps: [],
  } as unknown as ExploreData
}

const muted = {muted: true}
const blocked = {blocking: 'at://did:plc:me/app.bsky.graph.block/1'}

describe('profile mappers', () => {
  it('visit a profile everywhere it appears in a timeline page', () => {
    const owned = {associatedProfiles: [manton]}
    const timelinePage = page([
      item({
        actor: eric,
        collection: NSID.recommend,
        view: article(undefined, {
          ...owned,
          viewer: {knownLikers: [manton], knownLikerCount: 1},
          publisher: {...article().publisher!, ...owned},
        }),
      }),
      actorGroup({
        actor: eric,
        collection: NSID.recommend,
        view: article(undefined, owned),
        count: 2,
      }),
      subjectGroup({
        actors: [manton, caelin],
        collection: NSID.recommend,
        view: article(undefined, owned),
      }),
    ])
    // relatedViews once, three in the item's article, one per group.
    expect(
      findProfiles(manton.did, map =>
        mapTimelinePageProfiles(timelinePage, map),
      ),
    ).toHaveLength(6)
  })

  it('visit a profile everywhere it appears in the Explore data', () => {
    const data = explore({
      articles: [article(undefined, {associatedProfiles: [manton]})],
      publications: [{...publication(), subscribers: [manton]}],
      photos: [
        {
          ...gallery(manton),
          viewer: {knownLikers: [manton], knownLikerCount: 1},
        },
      ],
      livestreams: [livestream({associatedProfiles: [manton]})],
    })
    expect(
      findProfiles(manton.did, map => mapExploreProfiles(data, map)),
    ).toHaveLength(5)
  })
})

describe('mapExploreProfiles', () => {
  it('drops a publication whose author was blocked elsewhere', () => {
    const data = explore({
      publications: [
        {
          ...publication(),
          associatedProfiles: [manton],
          // Moderation takes the owner from the first backing record.
          associatedRefs: [
            {uri: recordUri(manton, NSID.publication), cid: 'bafycid'},
          ],
        },
      ],
    })
    const publicationsWith = (map: ProfileMapper) =>
      getAtmospherePublications(mapExploreProfiles(data, map), moderationOpts)
    expect(publicationsWith(shadowing({}))).toHaveLength(1)
    expect(publicationsWith(shadowing({[manton.did]: blocked}))).toEqual([])
  })
})

describe('mapTimelinePageProfiles', () => {
  it('drops activity by an actor muted elsewhere', () => {
    const entry = item({
      actor: debbie,
      collection: NSID.document,
      view: article(),
    })
    expect(rowsOf(shadowing({}), entry)).toHaveLength(1)
    expect(rowsOf(shadowing({[debbie.did]: muted}), entry)).toEqual([])
  })

  it('drops a recommended article whose author was blocked elsewhere', () => {
    const entry = item({
      actor: eric,
      collection: NSID.recommend,
      view: article(undefined, {
        // Moderation takes the owner from the first backing record.
        associatedRefs: [
          {uri: recordUri(manton, NSID.document), cid: 'bafycid'},
        ],
        associatedProfiles: [manton],
      }),
    })
    expect(rowsOf(shadowing({}), entry)).toHaveLength(1)
    expect(rowsOf(shadowing({[manton.did]: blocked}), entry)).toEqual([])
  })

  it('takes a recommender muted elsewhere out of the pill', () => {
    const [row] = rowsOf(
      shadowing({[danielle.did]: muted}),
      item({
        actor: debbie,
        collection: NSID.document,
        view: article(),
        relatedActivity: related([danielle, caelin, paul]),
      }),
    )
    expect(row.kind === 'card' && row.related).toEqual([
      {collection: NSID.recommend, actors: [caelin, paul], actorCount: 3},
    ])
  })
})
