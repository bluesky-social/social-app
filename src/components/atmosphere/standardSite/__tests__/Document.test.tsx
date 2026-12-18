import {type ModerationOpts} from '@bsky/sdk/moderation'
import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {render as baseRender, screen} from '@testing-library/react-native'

import {shareUrl} from '#/lib/sharing'
import {type app} from '#/lexicons'
import {Document} from '../Document'

let mockIsNative = false
const mockLongPresses: (() => void)[] = []

jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({
    atoms: new Proxy({}, {get: () => ({})}),
    palette: {primary_100: '#dcedff', primary_700: '#123456'},
  }),
  web: () => undefined,
}))
jest.mock('#/env', () => ({
  get IS_NATIVE() {
    return mockIsNative
  },
}))
jest.mock('#/analytics', () => ({useAnalytics: () => ({metric: jest.fn()})}))
jest.mock('#/lib/haptics', () => ({
  useHaptics: () => ({tap: jest.fn(), longPress: jest.fn()}),
}))
jest.mock('#/lib/sharing', () => ({shareUrl: jest.fn()}))
jest.mock('expo-image', () => ({Image: () => null}))
jest.mock('#/components/Link', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  const MockLink = ({
    children,
    onLongPress,
    testID,
    label,
  }: {
    children: React.ReactNode
    onLongPress?: () => void
    testID?: string
    label: string
  }) => {
    if (onLongPress) mockLongPresses.push(onLongPress)
    return createElement(View, {testID, accessibilityLabel: label}, children)
  }
  return {Link: MockLink}
})
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/components/atmosphere/LikeButton', () => ({
  LikeButton: () => null,
}))
jest.mock('#/components/atmosphere/LikeButton/useAtmosphereLike', () => ({
  toSubscribableView: () => ({}),
  useAtmosphereLike: () => ({canLike: false}),
}))
jest.mock(
  '#/components/atmosphere/dialogs/AtmosphereFirstActionWelcomeDialog',
  () => ({
    AtmosphereFirstActionWelcomeDialog: () => null,
  }),
)
jest.mock('#/components/Menu', () => ({}))
jest.mock('#/components/atmosphere/standardSite/PublicationIcon', () => ({
  PublicationIcon: () => null,
}))
let mockModerationOpts: ModerationOpts | undefined
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => mockModerationOpts,
}))
jest.mock('#/view/com/util/UserAvatar', () => ({UserAvatar: () => null}))
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/atmosphere/AtmosphereCardMenu', () => ({
  AtmosphereCardMenu: () => null,
}))
jest.mock('#/components/atmosphere/ActionButton', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Row: View, RowSpacer: () => null}
})
jest.mock('#/components/atmosphere/AtmosphereShareMenu', () => ({
  AtmosphereShareMenu: () => null,
}))

i18n.loadAndActivate({locale: 'en', messages: {}})
const render = (ui: React.ReactElement) =>
  baseRender(<I18nProvider i18n={i18n}>{ui}</I18nProvider>)

const view = {
  uri: 'https://example.com/post',
  title: 'Title',
  description: '',
  image: 'https://example.com/image.png',
} as unknown as app.bsky.embed.external.ViewArticle

beforeEach(() => {
  jest.clearAllMocks()
  mockIsNative = false
  mockLongPresses.length = 0
  mockModerationOpts = undefined
})

describe.each(['default', 'compact'] as const)(
  'native sharing (%s)',
  variant => {
    it.each([true, false])(
      'shares from the card link, with an optional onShareCallback: %s',
      withCallback => {
        mockIsNative = true
        const onShare = jest.fn()
        const onPress = jest.fn()
        render(
          <Document
            variant={variant}
            view={view}
            onShareCallback={withCallback ? onShare : undefined}
            onPressCallback={onPress}
          />,
        )

        expect(mockLongPresses).toHaveLength(1)
        mockLongPresses[0]()
        expect(shareUrl).toHaveBeenCalledTimes(1)
        expect(shareUrl).toHaveBeenCalledWith(view.uri)
        expect(onShare).toHaveBeenCalledTimes(withCallback ? 1 : 0)
        expect(onPress).not.toHaveBeenCalled()
      },
    )
  },
)

it('does not share on long press on web', () => {
  render(<Document view={view} />)

  expect(mockLongPresses).toHaveLength(0)
})

const publisher = {
  uri: 'https://example.com',
  title: 'Publication',
  description: '',
} satisfies app.bsky.embed.external.ViewArticlePublication

it.each([
  {variant: 'default', image: view.image, hasImage: true, hasThumb: false},
  {variant: 'default', image: undefined, hasImage: false, hasThumb: false},
  {variant: 'compact', image: view.image, hasImage: false, hasThumb: true},
  {variant: 'compact', image: undefined, hasImage: false, hasThumb: false},
] as const)(
  'shows the image for $variant with image $image',
  ({variant, image, hasImage, hasThumb}) => {
    const {queryByTestId} = render(
      <Document variant={variant} view={{...view, image, publisher}} />,
    )

    expect(!!queryByTestId('documentImage')).toBe(hasImage)
    expect(!!queryByTestId('documentThumbnail')).toBe(hasThumb)
    expect(!!queryByTestId('documentPublication')).toBe(true)
  },
)

it.each([view.image, undefined])(
  'names the author without a publication, with image %s',
  image => {
    render(
      <Document
        enableAuthorBylineFallback
        view={{
          ...view,
          image,
          associatedProfiles: [
            {
              did: 'did:plc:author',
              handle: 'riley.test',
              displayName: 'Riley',
            },
          ],
        }}
      />,
    )

    expect(screen.queryByTestId('documentPublication')).toBeNull()
    expect(screen.getByTestId('documentAuthorName')).toHaveTextContent(
      /^Riley$/,
    )
  },
)

describe('author banner', () => {
  const withBanner = {
    ...view,
    image: undefined,
    associatedProfiles: [
      {
        did: 'did:plc:author',
        handle: 'riley.test',
        banner: 'https://example.com/banner.jpg',
      } as app.bsky.actor.defs.ProfileViewBasic,
    ],
  }

  it('stands in for a missing image', () => {
    mockModerationOpts = {
      userDid: 'did:plc:viewer',
      prefs: {
        adultContentEnabled: false,
        labels: {},
        labelers: [],
        mutedWords: [],
        hiddenPosts: [],
      },
      labelDefs: {},
    }
    render(<Document view={withBanner} />)

    expect(screen.getByTestId('documentImage')).toBeTruthy()
  })

  it('is left out of compact cards', () => {
    mockModerationOpts = {
      userDid: 'did:plc:viewer',
      prefs: {
        adultContentEnabled: false,
        labels: {},
        labelers: [],
        mutedWords: [],
        hiddenPosts: [],
      },
      labelDefs: {},
    }
    render(<Document variant="compact" view={withBanner} />)

    expect(screen.queryByTestId('documentImage')).toBeNull()
    expect(screen.queryByTestId('documentThumbnail')).toBeNull()
  })

  it('waits for moderation', () => {
    render(<Document view={withBanner} />)

    expect(screen.queryByTestId('documentImage')).toBeNull()
  })
})

it('labels the card link with its publication, author and description', () => {
  render(
    <Document
      view={{
        ...view,
        description: 'A description',
        associatedProfiles: [{did: 'did:plc:author', handle: 'riley.test'}],
        publisher,
      }}
    />,
  )

  // sanitizeHandle wraps the handle in bidi isolation marks.
  expect(screen.getByTestId('documentLink').props.accessibilityLabel).toMatch(
    /^Title, Publication by \W*@riley\.test\W*, A description$/,
  )
})

it('leaves out the author without a publication by default', () => {
  render(
    <Document
      view={{
        ...view,
        associatedProfiles: [{did: 'did:plc:author', handle: 'riley.test'}],
      }}
    />,
  )

  expect(screen.queryByTestId('documentAuthorName')).toBeNull()
})

it('names the author after the publication', () => {
  render(
    <Document
      view={{
        ...view,
        associatedProfiles: [{did: 'did:plc:author', handle: 'riley.test'}],
        publisher,
      }}
    />,
  )

  expect(screen.getByTestId('documentPublication')).toHaveTextContent(
    'Publication',
  )
  // sanitizeHandle wraps the handle in bidi isolation marks.
  expect(screen.getByTestId('documentAuthor')).toHaveTextContent(
    /^\W*@riley\.test\W*$/,
  )
})
