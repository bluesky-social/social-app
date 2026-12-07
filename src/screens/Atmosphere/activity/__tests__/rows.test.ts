import {type app} from '#/lexicons'
import {type ActivityCardRow, type TimelineEntry, toActivityRows} from '../rows'
import {
  actorGroup,
  article,
  caelin,
  danielle,
  debbie,
  eric,
  everyone,
  gallery,
  item,
  label,
  livestream,
  manton,
  moderationOpts,
  NSID,
  page,
  paul,
  profile,
  publication,
  recordUri,
  related,
  subjectGroup,
} from './fixtures'

function rowsOf(...feed: TimelineEntry[]) {
  return toActivityRows(page(feed), 0, moderationOpts)
}

function cardOf(entry: TimelineEntry): ActivityCardRow {
  const [row] = rowsOf(entry)
  if (row.kind !== 'card') throw new Error(`expected card, got ${row.reason}`)
  return row
}

describe('toActivityRows', () => {
  it('maps a standalone item to a single-actor card with related recommends', () => {
    const row = cardOf(
      item({
        actor: debbie,
        collection: NSID.document,
        view: article(),
        relatedActivity: [
          ...related([danielle, caelin, paul]),
          // Only recommends render as pills.
          ...related([eric], 'app.bsky.feed.post'),
        ],
      }),
    )
    expect(row).toMatchObject({
      collection: NSID.document,
      actor: debbie,
      otherActorCount: 0,
      activityCount: 1,
      content: {type: 'article'},
    })
    expect(row.subjectUris).toBeUndefined()
    expect(row.related).toEqual([
      {
        collection: NSID.recommend,
        actors: [danielle, caelin, paul],
        actorCount: 3,
      },
    ])
  })

  it('counts every distinct recommender, even those without a profile', () => {
    const stranger = profile('stranger.example.com')
    const row = cardOf(
      item({
        actor: debbie,
        collection: NSID.document,
        view: article(),
        relatedActivity: related([danielle, caelin, danielle, stranger]),
      }),
    )
    expect(row.related).toEqual([
      {collection: NSID.recommend, actors: [danielle, caelin], actorCount: 3},
    ])
  })

  it('maps an actor group to its actor, newest card, and subjects', () => {
    const row = cardOf(
      actorGroup({
        actor: eric,
        collection: NSID.recommend,
        view: article('paul.pckt.blog'),
        count: 16,
      }),
    )
    expect(row).toMatchObject({
      collection: NSID.recommend,
      actor: eric,
      actors: [eric],
      otherActorCount: 0,
      activityCount: 16,
      content: {type: 'article'},
    })
    // The group lists the recommended articles, not the recommend records.
    expect(row.subjectUris).toHaveLength(16)
    expect(row.subjectUris?.[0]).toBe(recordUri(paul, NSID.document, '0'))
  })

  it('lists an actor group’s visible hydrated subjects', () => {
    const hidden = article('hidden.pckt.blog', {labels: [label('!hide')]})
    const row = cardOf(
      actorGroup({
        actor: eric,
        collection: NSID.document,
        view: hidden,
        moreViews: [article('a.pckt.blog'), hidden, article('b.pckt.blog')],
        count: 5,
      }),
    )
    // The hidden newest subject doesn't hide the group; the next one leads.
    expect(row.content.view.uri).toBe('https://a.pckt.blog/post')
    expect(row.groupItems?.map(item => item.uri)).toEqual([
      recordUri(eric, NSID.document, '1'),
      recordUri(eric, NSID.document, '3'),
    ])
    expect(row.subjectUris).toHaveLength(5)

    // One visible card is a plain row, not a list.
    const single = cardOf(
      actorGroup({
        actor: eric,
        collection: NSID.document,
        view: article(),
        moreViews: [hidden],
        count: 2,
      }),
    )
    expect(single.groupItems).toBeUndefined()
  })

  it('maps a subject group to its distinct actors, newest first', () => {
    const row = cardOf(
      subjectGroup({
        actors: [danielle, caelin, danielle, paul],
        collection: NSID.recommend,
        view: article('caelin.pckt.blog'),
      }),
    )
    expect(row).toMatchObject({
      actor: danielle,
      actors: [danielle, caelin, paul],
      otherActorCount: 2,
      activityCount: 1,
    })
  })

  it('counts subject group actors the timeline returned no profile for', () => {
    const actors = [danielle, caelin, paul, eric]
    const [row] = toActivityRows(
      page(
        [
          subjectGroup({
            actors,
            collection: NSID.recommend,
            view: article('caelin.pckt.blog'),
          }),
        ],
        // Like the appview, only the newest three actors' profiles.
        actors.slice(0, 3),
      ),
      0,
      moderationOpts,
    )
    expect(row).toMatchObject({
      actor: danielle,
      actors: [danielle, caelin, paul],
      otherActorCount: 3,
    })
  })

  it.each([
    [NSID.subscription, publication(), 'publication'],
    [NSID.gallery, gallery(), 'gallery'],
    [NSID.livestream, livestream(), 'livestream'],
  ] as const)('maps %s to %s content', (collection, view, type) => {
    const actor = collection === NSID.gallery ? manton : debbie
    expect(cardOf(item({actor, collection, view}))).toMatchObject({
      collection,
      content: {type},
    })
  })

  it('warns instead of dropping entries it cannot render', () => {
    const rows = toActivityRows(
      page(
        [
          item({
            actor: debbie,
            collection: 'social.grain.favorite',
            view: gallery(),
          }),
          item({actor: debbie, collection: NSID.document, view: gallery()}),
          item({actor: paul, collection: NSID.document, view: article()}),
          item({
            actor: manton,
            collection: NSID.gallery,
            view: {...gallery(), items: []},
          }),
          {
            $type: 'app.bsky.unspecced.getAtmosphereTimelineV2#somethingNew',
          } as never,
        ],
        everyone.filter(p => p !== paul),
      ),
      0,
      moderationOpts,
    )
    expect(rows.map(row => row.kind === 'warning' && row.reason)).toEqual([
      'unsupported-entry',
      'unexpected-content',
      'missing-actor',
      'unexpected-content',
      'unsupported-entry',
    ])
    expect(new Set(rows.map(row => row.key)).size).toBe(rows.length)
  })

  it('keeps fallback keys unique across pages', () => {
    const unknown = {
      $type: 'app.bsky.unspecced.getAtmosphereTimelineV2#somethingNew',
    } as never
    const [first] = toActivityRows(page([unknown]), 0, moderationOpts)
    const [second] = toActivityRows(page([unknown]), 1, moderationOpts)
    expect(first.key).not.toBe(second.key)
  })
})

describe('toActivityRows moderation', () => {
  function documentBy(actor = debbie, view = article()) {
    return item({actor, collection: NSID.document, view})
  }

  it('drops cards hidden by a !hide label', () => {
    expect(
      rowsOf(
        documentBy(debbie, article(undefined, {labels: [label('!hide')]})),
      ),
    ).toEqual([])
  })

  it('keeps cards the user can click through, with their blur', () => {
    const row = cardOf(
      documentBy(debbie, article(undefined, {labels: [label('!warn')]})),
    )
    expect(row.moderation.blur).toBe(true)
    expect(row.moderation.noOverride).toBe(false)
  })

  it('drops cards filtered from lists, such as a muted actor', () => {
    const muted = {...debbie, viewer: {muted: true}}
    expect(
      toActivityRows(page([documentBy(muted)], [muted]), 0, moderationOpts),
    ).toEqual([])
  })

  it('leaves moderated recommenders out of the pill but keeps their count', () => {
    const muted = {...danielle, viewer: {muted: true}}
    const withRecommenders = (actors: (typeof danielle)[]) => {
      const [row] = toActivityRows(
        page(
          [
            item({
              actor: debbie,
              collection: NSID.document,
              view: article(),
              relatedActivity: related(actors),
            }),
          ],
          [debbie, ...actors],
        ),
        0,
        moderationOpts,
      )
      return row.kind === 'card' ? row.related : undefined
    }

    expect(withRecommenders([muted, caelin, paul])).toEqual([
      {collection: NSID.recommend, actors: [caelin, paul], actorCount: 3},
    ])
    // With nobody left to name, there's no pill.
    expect(withRecommenders([muted])).toEqual([])
  })

  it('leads a subject group with its newest visible actor', () => {
    const muted = {...danielle, viewer: {muted: true}}
    const groupOf = (actors: (typeof danielle)[]) =>
      toActivityRows(
        page(
          [
            subjectGroup({
              actors,
              collection: NSID.recommend,
              view: article('caelin.pckt.blog'),
            }),
          ],
          actors,
        ),
        0,
        moderationOpts,
      )

    // Hidden actors are left out of the names but still counted.
    expect(groupOf([muted, caelin, paul])).toMatchObject([
      {kind: 'card', actor: caelin, actors: [caelin, paul], otherActorCount: 2},
    ])
    expect(groupOf([caelin, muted])).toMatchObject([
      {kind: 'card', actor: caelin, actors: [caelin], otherActorCount: 1},
    ])
    // With nobody visible to lead, the group is dropped.
    expect(groupOf([muted, {...paul, viewer: {muted: true}}])).toEqual([])
  })

  it('drops an article when its publisher is hidden', () => {
    const view = article()
    view.publisher = {...view.publisher!, labels: [label('!hide')]}
    expect(rowsOf(documentBy(debbie, view))).toEqual([])
  })
})

describe('toActivityRows post images', () => {
  const DOCUMENT = recordUri(paul, NSID.document)
  const THUMB = 'https://cdn.example.com/link-card.jpg'

  function linkPost({
    refs = [DOCUMENT],
    labels = [],
    thumb = THUMB,
    embed,
  }: {
    refs?: string[]
    labels?: string[]
    thumb?: string
    embed?: app.bsky.feed.defs.PostView['embed']
  } = {}): app.bsky.feed.defs.PostView {
    const uri = recordUri(paul, 'app.bsky.feed.post')
    return {
      $type: 'app.bsky.feed.defs#postView',
      uri,
      cid: 'bafycid',
      author: paul,
      record: {},
      indexedAt: '2026-11-11T12:00:00.000Z',
      labels: labels.map(val => label(val, uri)),
      embed: embed ?? {
        $type: 'app.bsky.embed.external#view',
        external: {
          uri: 'https://debbie.leaflet.pub/post',
          title: '',
          description: '',
          thumb,
          associatedRefs: refs.map(ref => ({uri: ref, cid: 'bafycid'})),
        },
      },
    } as app.bsky.feed.defs.PostView
  }

  function cardWithPost(
    post: app.bsky.feed.defs.PostView,
    view = article(),
    opts = moderationOpts,
  ): ActivityCardRow {
    const entry = item({actor: debbie, collection: NSID.document, view})
    if (!('subject' in entry)) throw new Error('expected an activity item')
    const [row] = toActivityRows(
      page([{...entry, subject: {...entry.subject, bskyPostView: post}}]),
      0,
      opts,
    )
    if (row?.kind !== 'card') throw new Error('expected a card')
    return row
  }

  it('uses the linked post card image for an article without one', () => {
    const row = cardWithPost(linkPost())
    expect(row.content.view).toMatchObject({image: THUMB})
    expect(row.moderation.blur).toBe(false)
  })

  // TODO: add the non-matching case once the link pattern lands.
  it('prefers the linked post card image when the link matches', () => {
    const row = cardWithPost(
      linkPost(),
      article(undefined, {image: 'https://cdn.example.com/cover.jpg'}),
    )
    expect(row.content.view).toMatchObject({image: THUMB})
  })

  it('keeps the article image and ignores the post moderation without a post thumbnail', () => {
    const row = cardWithPost(
      linkPost({labels: ['graphic-media'], thumb: ''}),
      article(undefined, {image: 'https://cdn.example.com/cover.jpg'}),
    )
    expect(row.content.view).toMatchObject({
      image: 'https://cdn.example.com/cover.jpg',
    })
    expect(row.moderation.blur).toBe(false)
  })

  it.each([
    [
      'links another document',
      linkPost({refs: [recordUri(paul, NSID.document, '2')]}),
    ],
    ['has no associated refs', linkPost({refs: []})],
    [
      'has no link card',
      linkPost({
        embed: {$type: 'app.bsky.embed.images#view', images: []},
      }),
    ],
  ])('ignores a post that %s', (_, post) => {
    expect(cardWithPost(post).content.view).not.toHaveProperty('image')
  })

  it('applies only the post media moderation to a borrowed image', () => {
    const opts = {
      ...moderationOpts,
      prefs: {
        ...moderationOpts.prefs,
        adultContentEnabled: true,
        labels: {'graphic-media': 'warn' as const},
      },
    }
    const rowOf = (post: app.bsky.feed.defs.PostView) =>
      cardWithPost(post, article(), opts)

    expect(rowOf(linkPost({labels: ['graphic-media']})).moderation.blur).toBe(
      true,
    )
    expect(rowOf(linkPost({labels: ['!warn']})).moderation.blur).toBe(false)
  })
})
