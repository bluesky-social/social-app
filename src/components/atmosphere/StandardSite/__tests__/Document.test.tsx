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
  }: {
    children: React.ReactNode
    onLongPress?: () => void
    testID?: string
  }) => {
    if (onLongPress) mockLongPresses.push(onLongPress)
    return createElement(View, {testID}, children)
  }
  return {Link: MockLink, InlineLinkText: MockLink}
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
  useAtmosphereLiked: () => false,
}))
jest.mock(
  '#/components/atmosphere/Dialogs/AtmosphereFirstActionWelcomeDialog',
  () => ({
    AtmosphereFirstActionWelcomeDialog: () => null,
  }),
)
jest.mock('#/components/Menu', () => ({}))
jest.mock('#/components/atmosphere/StandardSite/PublicationIcon', () => ({
  PublicationIcon: () => null,
}))
jest.mock('#/components/icons/Check', () => ({
  CheckThick_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/atmosphere/useCardAuthorPress', () => ({
  useCardAuthorPress: () => () => {},
}))
jest.mock('#/components/atmosphere/AtmosphereCardMenu', () => ({
  AtmosphereCardMenu: () => null,
}))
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
})

describe.each(['default', 'compact'] as const)(
  'native sharing (%s)',
  variant => {
    it.each([true, false])(
      'shares from article links, with an optional onShareCallback: %s',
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

        const linkCount = variant === 'compact' ? 1 : 2
        expect(mockLongPresses).toHaveLength(linkCount)
        mockLongPresses.forEach(onLongPress => onLongPress())
        expect(shareUrl).toHaveBeenCalledTimes(linkCount)
        expect(shareUrl).toHaveBeenCalledWith(view.uri)
        expect(onShare).toHaveBeenCalledTimes(withCallback ? linkCount : 0)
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
  {variant: 'default' as const, image: view.image, hasImage: true},
  {variant: 'default' as const, image: undefined, hasImage: false},
  {variant: 'compact' as const, image: view.image, hasImage: false},
])(
  'uses the right header for $variant with image $image',
  ({variant, image, hasImage}) => {
    const {queryByTestId} = render(
      <Document variant={variant} view={{...view, image, publisher}} />,
    )

    expect(!!queryByTestId('documentImage')).toBe(hasImage)
    expect(!!queryByTestId('documentPublicationBar')).toBe(hasImage)
    expect(!!queryByTestId('documentGeneratedHeader')).toBe(!hasImage)
  },
)

it('names the author under the publication', () => {
  render(
    <Document
      view={{
        ...view,
        associatedProfiles: [{did: 'did:plc:author', handle: 'riley.test'}],
        publisher,
      }}
    />,
  )

  // sanitizeHandle wraps the handle in bidi isolation marks.
  expect(screen.getByText(/^by \W*@riley\.test\W*$/)).toBeTruthy()
  expect(screen.getByTestId('documentAuthor')).toBeTruthy()
})
