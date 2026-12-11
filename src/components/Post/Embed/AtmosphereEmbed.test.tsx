import {
  moderatePost,
  type ModerationOpts,
  type ModerationUI,
} from '@bsky/sdk/moderation'
import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {
  fireEvent,
  render as baseRender,
  screen,
} from '@testing-library/react-native'

import {type app} from '#/lexicons'
import {Embed, PostEmbedViewContext} from './index'

// Full view validation needs the real CID parser, not the global mock.
jest.unmock('multiformats/cid')

let mockEnabled = false
let mockAtProvider = false
let mockOpts: ModerationOpts | undefined

jest.mock('#/analytics', () => ({
  useAnalytics: () => ({
    features: {
      PostAtmosphereEmbedEnable: 'post_atmosphere_embed:enable',
      enabled: (feature: string) =>
        feature === 'post_atmosphere_embed:enable' && mockEnabled,
    },
  }),
}))
jest.mock('#/alf', () => ({
  atoms: {mt_sm: {marginTop: 8}},
  web: () => undefined,
}))
jest.mock('#/view/com/util/EventStopper', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  return {
    EventStopper: (props: object) =>
      createElement(View, {...props, testID: 'eventStopper'}),
  }
})
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => mockOpts,
}))
jest.mock('#/components/moderation/ContentHider', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  return {
    ContentHider: (props: object) =>
      createElement(View, {...props, testID: 'contentHider'}),
  }
})
jest.mock('#/components/atmosphere/StandardSite/DocumentCover', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  return {
    DocumentCover: (props: object) =>
      createElement(View, {...props, testID: 'documentCover'}),
  }
})
jest.mock('#/components/atmosphere/StandardSite/PublicationCover', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  return {
    PublicationCover: (props: object) =>
      createElement(View, {...props, testID: 'publicationCover'}),
  }
})
jest.mock('#/components/atmosphere/PhotoCard', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  return {
    PhotoCard: (props: object) =>
      createElement(View, {...props, testID: 'photoCard'}),
  }
})
jest.mock('./ExternalEmbed', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  return {ExternalEmbed: () => createElement(View, {testID: 'externalEmbed'})}
})
jest.mock('./AtCard', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  return {AtCard: () => createElement(View, {testID: 'atCard'})}
})
jest.mock('./AtCard/providers', () => ({
  getAtCardProvider: () => (mockAtProvider ? {} : undefined),
}))
jest.mock('./StandardSiteEmbed', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  return {
    StandardSiteEmbed: () => createElement(View, {testID: 'standardSiteEmbed'}),
  }
})
jest.mock('./PostPlaceholder', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {PostPlaceholder: Text}
})
// Unrelated embed types and post chrome aren't exercised here.
jest.mock('#/lib/at-card', () => ({getEmbedCreator: () => undefined}))
jest.mock('#/lib/routes/links', () => ({}))
jest.mock('#/state/queries/profile', () => ({}))
jest.mock('#/state/session', () => ({}))
jest.mock('#/view/com/util/Link', () => ({}))
jest.mock('#/view/com/util/PostMeta', () => ({}))
jest.mock('#/screens/PostThread/components/ThreadItemPostNumber', () => ({}))
jest.mock('#/components/hooks/useInteractionState', () => ({}))
jest.mock('#/components/images/Gallery', () => ({}))
jest.mock('#/components/moderation/PostAlerts', () => ({}))
jest.mock(
  '#/components/moderation/ReportDialog/ReportDialogMetadataContext',
  () => ({}),
)
jest.mock('#/components/RichText', () => ({}))
jest.mock('#/components/StarterPack/StarterPackCard', () => ({}))
jest.mock('#/components/SubtleHover', () => ({}))
jest.mock('./ChatInviteEmbed', () => ({}))
jest.mock('./FeedEmbed', () => ({}))
jest.mock('./ImageEmbed', () => ({}))
jest.mock('./ListEmbed', () => ({}))
jest.mock('./VideoEmbed', () => ({}))

const owner = {
  did: 'did:web:owner.test',
  handle: 'owner.test',
} satisfies app.bsky.actor.defs.ProfileViewBasic
const ref = {
  uri: 'at://did:web:owner.test/site.standard.document/1',
  cid: 'bafyreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku',
} as const
const external = {
  uri: 'https://owner.test/article',
  title: 'Legacy title',
  description: 'Legacy description',
} satisfies app.bsky.embed.external.ViewExternal
const article = {
  $type: 'app.bsky.embed.external#viewArticle',
  uri: external.uri,
  title: 'Hydrated article',
  description: 'Hydrated description',
  likeCount: 42,
  viewer: {},
  associatedRefs: [ref],
  associatedProfiles: [owner],
} satisfies app.bsky.embed.external.ViewArticle
const publication = {
  ...article,
  $type: 'app.bsky.embed.external#viewArticlePublication',
  subscriptionCount: 12,
  associatedRefs: [
    {...ref, uri: 'at://did:web:owner.test/site.standard.publication/1'},
  ],
} satisfies app.bsky.embed.external.ViewArticlePublication
const gallery = {
  ...article,
  $type: 'app.bsky.embed.external#viewGallery',
  associatedRefs: [
    {...ref, uri: 'at://did:web:owner.test/social.grain.gallery/1'},
  ],
  items: [
    {
      $type: 'app.bsky.embed.external#viewGalleryImage',
      thumbnail: 'https://owner.test/thumb.jpg',
      fullsize: 'https://owner.test/full.jpg',
    },
  ],
} satisfies app.bsky.embed.external.ViewGallery
const opts: ModerationOpts = {
  userDid: 'did:web:viewer.test',
  prefs: {
    adultContentEnabled: true,
    labels: {porn: 'warn'},
    labelers: [],
    mutedWords: [{value: 'spoiler', targets: ['content']}],
    hiddenPosts: [],
  },
}

function embed(data?: app.bsky.embed.external.View['data']) {
  return {
    $type: 'app.bsky.embed.external#view',
    external,
    data,
  } satisfies app.bsky.embed.external.View
}

i18n.loadAndActivate({locale: 'en', messages: {}})
const render = (ui: React.ReactElement) =>
  baseRender(<I18nProvider i18n={i18n}>{ui}</I18nProvider>)

beforeEach(() => {
  mockEnabled = true
  mockAtProvider = false
  mockOpts = undefined
})

it.each([
  {data: article, testID: 'documentCover'},
  {data: publication, testID: 'publicationCover'},
  {data: gallery, testID: 'photoCard'},
])(
  'renders $testID from hydrated data and forwards open/style props',
  ({data, testID}) => {
    const onOpen = jest.fn()
    render(
      <Embed embed={embed(data)} onOpen={onOpen} style={{marginBottom: 3}} />,
    )

    const card = screen.getByTestId(testID)
    expect(card.props.view).toBe(data)
    expect(screen.getByTestId('eventStopper')).toHaveStyle({marginBottom: 3})
    fireEvent(card, 'onPressCallback')
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('externalEmbed')).toBeNull()
  },
)

it.each([
  {image: 'cover', link: `${external.uri}/l-quote/1_0-1_20`, expected: 'cover'},
  {
    image: undefined,
    link: `${external.uri}/l-quote/1_0-1_20`,
    expected: undefined,
  },
  {image: 'cover', link: external.uri, expected: 'cover'},
  {image: undefined, link: external.uri, expected: undefined},
] as const)(
  'never uses the link preview image for an article (image: $image, link: $link)',
  ({image, link, expected}) => {
    const thumb = 'https://cdn.test/thumb.jpg'
    const cover = 'https://owner.test/cover.jpg'
    render(
      <Embed
        embed={{
          ...embed({...article, image: image && cover}),
          external: {...external, uri: link, thumb},
        }}
      />,
    )
    expect(screen.getByTestId('documentCover').props.view).toEqual(
      expect.objectContaining({image: expected && {thumb, cover}[expected]}),
    )
  },
)

it.each([false, true])(
  'preserves legacy rich cards with the flag off (AT provider: %s)',
  atProvider => {
    mockEnabled = false
    mockAtProvider = atProvider
    render(
      <Embed
        embed={{
          ...embed(article),
          external: {...external, associatedRefs: [ref]},
        }}
      />,
    )
    expect(
      screen.getByTestId(atProvider ? 'atCard' : 'standardSiteEmbed'),
    ).toBeTruthy()
    expect(screen.queryByTestId('documentCover')).toBeNull()
  },
)

it('prefers hydrated data to the existing provider routing', () => {
  mockAtProvider = true
  render(<Embed embed={embed(gallery)} />)
  expect(screen.getByTestId('photoCard')).toBeTruthy()
  expect(screen.queryByTestId('atCard')).toBeNull()
})

it.each([
  undefined,
  {$type: 'unknown.modality'},
  {...article, title: undefined},
  {...gallery, items: []},
  {...gallery, associatedProfiles: []},
  {...gallery, items: [{$type: 'unknown.image'}]},
  {...article, $type: 'app.bsky.embed.external#viewLivestream', active: true},
])('falls back when data is absent, unsupported, or unusable: %j', data => {
  render(<Embed embed={embed(data as app.bsky.embed.external.View['data'])} />)
  expect(screen.getByTestId('externalEmbed')).toBeTruthy()
})

it.each(Object.values(PostEmbedViewContext))(
  'renders hydrated cards in %s, including within quotes',
  viewContext => {
    render(
      <Embed embed={embed(article)} viewContext={viewContext} isWithinQuote />,
    )
    expect(screen.getByTestId('documentCover')).toBeTruthy()
  },
)

it('renders hydrated media alongside a quoted record', () => {
  render(
    <Embed
      embed={{
        $type: 'app.bsky.embed.recordWithMedia#view',
        media: embed(article),
        record: {
          $type: 'app.bsky.embed.record#view',
          record: {
            $type: 'app.bsky.embed.record#viewNotFound',
            uri: 'at://did:web:owner.test/app.bsky.feed.post/1',
            notFound: true,
          },
        },
      }}
    />,
  )
  expect(screen.getByTestId('documentCover')).toBeTruthy()
  expect(screen.getByText('Deleted')).toBeTruthy()
})

it.each([
  'title',
  'description',
  'publisher',
  'owner',
  'galleryAlt',
  'externalLabel',
  'postLabel',
])('merges %s moderation into the card hider', field => {
  mockOpts = opts
  const label = {
    src: owner.did,
    uri: ref.uri,
    val: 'porn',
    cts: '2026-12-03T12:00:00Z',
  } as const
  let data: app.bsky.embed.external.View['data'] = article
  const view = {
    ...embed(data),
    external: {...external} as app.bsky.embed.external.ViewExternal,
  }
  if (field === 'title' || field === 'description')
    data = {...article, [field]: 'spoiler'}
  if (field === 'publisher')
    data = {...article, publisher: {...publication, title: 'spoiler'}}
  if (field === 'owner')
    data = {
      ...article,
      associatedProfiles: [
        {
          ...owner,
          viewer: {blocking: 'at://did:web:viewer.test/app.bsky.graph.block/1'},
        },
      ],
    }
  if (field === 'galleryAlt')
    data = {...gallery, items: [{...gallery.items[0], alt: 'spoiler'}]}
  if (field === 'externalLabel') {
    view.external = {...external, associatedRefs: [ref], labels: [label]}
  }
  const moderation =
    field === 'postLabel'
      ? moderatePost(
          {
            uri: ref.uri,
            cid: ref.cid,
            author: owner,
            record: {},
            indexedAt: label.cts,
            labels: [label],
          },
          opts,
        )
      : undefined

  render(<Embed embed={{...view, data}} moderation={moderation} />)
  const modui = screen.getByTestId('contentHider').props.modui as ModerationUI
  expect(modui.blur).toBe(true)
  if (field === 'owner') expect(modui.noOverride).toBe(true)
})
