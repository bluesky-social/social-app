import {type ModerationUI} from '@bsky/sdk/moderation'

import {
  actorGroup,
  article,
  eric,
  gallery,
  label,
  moderationOpts,
  NSID,
  page,
  publication,
} from '#/screens/Atmosphere/ActivityTab/__tests__/fixtures'
import {
  getActivityGroupLayout,
  getMoreRowImages,
} from '#/screens/Atmosphere/ActivityTab/data/groupLayout'
import {
  type ActivityGroupItem,
  toActivityRows,
} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {type AtmosphereContent} from '#/components/atmosphere/content'

type View = Parameters<typeof actorGroup>[0]['view']

const shown = {}
const hidden = {labels: [label('!hide')]}
const blurred = {labels: [label('!warn')]}

/**
 * The layout of an actor group of `count` subjects, of which the first few
 * are hydrated, each as `shown`, `hidden` or `blurred`. Items are named by
 * their subject's place in the group, from 0.
 */
function layoutOf(
  collection: string,
  makeView: () => View,
  hydrated: object[],
  count: number,
) {
  const [lead, ...more] = hydrated.map(overrides => ({
    ...makeView(),
    ...overrides,
  })) as View[]
  const [row] = toActivityRows(
    page([
      actorGroup({actor: eric, collection, view: lead, moreViews: more, count}),
    ]),
    0,
    moderationOpts,
  )
  if (row.kind !== 'card') throw new Error('Expected a card')
  const layout = getActivityGroupLayout(row)
  const index = (uri: string) => Number(uri.split('/').pop())
  return (
    layout && {
      compact: layout.compact.map(item => index(item.uri)),
      more: layout.more && {
        uris: layout.more.uris.map(index),
        items: layout.more.items.map(item => index(item.uri)),
      },
    }
  )
}

describe.each([
  [
    'articles',
    NSID.document,
    () => article(undefined, {image: 'https://example.com/cover.jpg'}),
  ],
  ['galleries', NSID.gallery, () => gallery()],
])('getActivityGroupLayout for %s', (_, collection, makeView) => {
  const layout = (hydrated: object[], count: number) =>
    layoutOf(collection, makeView, hydrated, count)

  it('shows a compact card for each of 1 or 2 extra items', () => {
    expect(layout([shown, shown], 2)).toEqual({compact: [1]})
    expect(layout([shown, shown, shown], 3)).toEqual({compact: [1, 2]})
  })

  it('drops undrawable items among 1 or 2 extra items', () => {
    expect(layout([shown, hidden, shown], 3)).toEqual({compact: [2]})
    // Unhydrated
    expect(layout([shown, shown], 3)).toEqual({compact: [1]})
    expect(layout([shown], 3)).toBeUndefined()
  })

  it('masks blurred items rather than dropping them', () => {
    expect(layout([shown, blurred], 2)).toEqual({compact: [1]})
  })

  it('shows one compact card and a row for the rest of 3 or more', () => {
    expect(layout([shown, shown, shown], 5)).toEqual({
      compact: [1],
      more: {uris: [2, 3, 4], items: [2]},
    })
  })

  it('picks the top-ranked item for the compact card', () => {
    // Blurred items rank last.
    expect(layout([shown, blurred, shown], 4)).toEqual({
      compact: [2],
      more: {uris: [1, 3], items: [1]},
    })
  })

  it('keeps the row when only the lead is drawable', () => {
    expect(layout([shown, hidden, hidden], 4)).toEqual({
      compact: [],
      more: {uris: [1, 2, 3], items: []},
    })
  })
})

describe('getActivityGroupLayout for text-only articles', () => {
  const image = {image: 'https://example.com/cover.jpg'}
  const textOnly = {image: undefined}
  const layout = (hydrated: object[], count: number) =>
    layoutOf(NSID.document, () => article(), hydrated, count)

  it('moves them from compact cards to the row', () => {
    expect(layout([image, textOnly], 2)).toEqual({
      compact: [],
      more: {uris: [1], items: [1]},
    })
    expect(layout([image, image, textOnly], 3)).toEqual({
      compact: [1],
      more: {uris: [2], items: [2]},
    })
  })

  it('groups the rest as usual', () => {
    // The row opens items in group order, and ranks the ones it shows.
    expect(layout([image, textOnly, image, image, image], 7)).toEqual({
      compact: [2],
      more: {uris: [1, 3, 4, 5, 6], items: [3, 4, 1]},
    })
  })
})

describe('getActivityGroupLayout with 5 hydrated items', () => {
  it('still shows at most 2 compact cards', () => {
    const hydrated = [shown, shown, shown, shown, shown]
    expect(layoutOf(NSID.gallery, gallery, hydrated, 5)).toEqual({
      compact: [1],
      more: {uris: [2, 3, 4], items: [2, 3, 4]},
    })
    expect(layoutOf(NSID.subscription, publication, hydrated, 5)).toEqual({
      compact: [],
      more: {uris: [1, 2, 3, 4], items: [1, 2, 3, 4]},
    })
  })
})

describe('getActivityGroupLayout for publications', () => {
  const layout = (hydrated: object[], count: number) =>
    layoutOf(NSID.subscription, publication, hydrated, count)

  it('shows a compact card for the only extra item, if drawable', () => {
    expect(layout([shown, shown], 2)).toEqual({compact: [1]})
    expect(layout([shown, blurred], 2)).toEqual({compact: [1]})
    expect(layout([shown, hidden], 2)).toBeUndefined()
  })

  it('shows only the row for 2 or more extra items', () => {
    expect(layout([shown, shown, shown], 3)).toEqual({
      compact: [],
      more: {uris: [1, 2], items: [1, 2]},
    })
  })

  it('keeps the row when only the lead is drawable', () => {
    expect(layout([shown, hidden], 3)).toEqual({
      compact: [],
      more: {uris: [1, 2], items: []},
    })
  })
})

function itemOf(content: AtmosphereContent, blur = false): ActivityGroupItem {
  return {
    uri: 'at://did:plc:paul/site.standard.document/1',
    content,
    moderation: {blur} as ModerationUI,
  }
}

function images(items: ActivityGroupItem[]) {
  return getMoreRowImages(items).map(image =>
    image.type === 'image' ? image.uri : `icon:${image.view.uri}`,
  )
}

describe('getMoreRowImages', () => {
  it('uses an article’s image, or else its publication’s icon, once each', () => {
    const view = (host: string, image?: `https://${string}`) => ({
      type: 'article' as const,
      view: article(host, {image}),
    })
    expect(
      images([
        itemOf(view('a.blog', 'https://cdn.test/a.jpg')),
        itemOf(view('b.blog')),
        itemOf(view('b.blog')),
        itemOf(view('c.blog', 'https://cdn.test/c.jpg'), true),
        itemOf(view('d.blog', 'https://cdn.test/d.jpg')),
        itemOf(view('e.blog', 'https://cdn.test/e.jpg')),
      ]),
    ).toEqual([
      'https://cdn.test/a.jpg',
      'icon:https://b.blog',
      'https://cdn.test/d.jpg',
    ])
  })

  it('uses a gallery’s first photo', () => {
    expect(images([itemOf({type: 'gallery', view: gallery()})])).toEqual([
      'https://cdn.example.com/thumb.jpg',
    ])
  })

  it('uses a publication’s icon', () => {
    expect(
      images([itemOf({type: 'publication', view: publication()})]),
    ).toEqual(['icon:https://paul.leaflet.pub'])
  })
})
