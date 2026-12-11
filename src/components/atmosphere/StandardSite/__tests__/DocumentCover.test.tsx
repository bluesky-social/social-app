import {StyleSheet} from 'react-native'
import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {act, render as baseRender, screen} from '@testing-library/react-native'

import {shareUrl} from '#/lib/sharing'
import {contrastRatio} from '#/alf/util/colorGeneration'
import {type app} from '#/lexicons'
import {DocumentCover} from '../DocumentCover'

let mockIsNative = false
const mockLongPresses: (() => void)[] = []
const mockThemes: string[] = []
let mockEdgeColor: string | undefined
let mockBanner: string | undefined
const mockProfileQuery = jest.fn((_opts: {did?: string}) => ({
  data: mockBanner ? {banner: mockBanner} : undefined,
}))

jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({
    name: 'light',
    atoms: new Proxy({}, {get: () => ({color: '#111111'})}),
    palette: {white: '#ffffff'},
  }),
  ThemeProvider: ({
    theme,
    children,
  }: {
    theme: string
    children: React.ReactNode
  }) => {
    mockThemes.push(theme)
    return children
  },
  utils: {alpha: (color: string) => color},
}))
jest.mock('#/env', () => ({
  get IS_NATIVE() {
    return mockIsNative
  },
}))
jest.mock('#/lib/haptics', () => ({
  useHaptics: () => ({tap: jest.fn(), longPress: jest.fn()}),
}))
jest.mock('#/lib/sharing', () => ({shareUrl: jest.fn()}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))
jest.mock('#/state/queries', () => ({STALE: {MINUTES: {FIVE: 0}}}))
jest.mock('#/state/queries/profile', () => ({
  useProfileQuery: (opts: {did?: string}) => mockProfileQuery(opts),
}))
const mockEdgeColorOptions = jest.fn((_options?: {enabled?: boolean}) => {})
jest.mock('#/components/atmosphere/edgeColor', () => ({
  useImageEdgeColor: (uri?: string, options?: {enabled?: boolean}) => {
    mockEdgeColorOptions(options)
    return uri ? mockEdgeColor : undefined
  },
}))
jest.mock('#/view/com/util/UserAvatar', () => ({
  PreviewableUserAvatar: () => null,
}))
jest.mock('#/screens/Atmosphere/metrics/context', () => ({
  useLogContentPress: () => () => {},
}))
let mockOnImageLoad: (() => void) | undefined
jest.mock('expo-image', () => ({
  Image: ({onLoad}: {onLoad?: () => void}) => {
    mockOnImageLoad = onLoad
    return null
  },
}))
jest.mock('expo-linear-gradient', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {LinearGradient: View}
})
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
jest.mock('#/components/atmosphere/AppName', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    AppName: ({app}: {app: {name: string}}) => <Text>{app.name}</Text>,
  }
})
jest.mock('#/components/atmosphere/Likes/LikeButton', () => ({
  LikeButton: () => null,
}))
jest.mock('#/components/atmosphere/StandardSite/Document', () => ({
  DocumentMenu: () => null,
}))
jest.mock('#/components/atmosphere/StandardSite/PublicationIcon', () => ({
  PublicationIcon: () => null,
}))
jest.mock('#/components/atmosphere/useCardAuthorPress', () => ({
  useCardAuthorPress: () => () => {},
}))
jest.mock('#/components/icons/Page', () => ({
  PageText_Stroke2_Corner0_Rounded: () => null,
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
  description: 'A description',
  image: 'https://example.com/image.png',
} as unknown as app.bsky.embed.external.ViewArticle

const publisher = {
  uri: 'https://example.com',
  title: 'Publication',
  description: '',
} satisfies app.bsky.embed.external.ViewArticlePublication

const author = {
  did: 'did:plc:author',
  handle: 'riley.test',
  displayName: 'Riley',
} satisfies app.bsky.actor.defs.ProfileViewBasic

/** A dark accent with light text, as a publication would set it. */
const theme = {accent: '#1f2a52', accentForeground: '#ffffff'}

beforeEach(() => {
  jest.clearAllMocks()
  mockIsNative = false
  mockLongPresses.length = 0
  mockThemes.length = 0
  mockEdgeColor = undefined
  mockBanner = undefined
})

it('puts the article image above the title, description and byline', () => {
  render(
    <DocumentCover
      view={{...view, associatedProfiles: [author], publisher}}
      onPressCallback={() => {}}
    />,
  )

  expect(screen.getByTestId('documentCoverImage')).toBeTruthy()
  expect(screen.getByTestId('documentCoverGradient')).toBeTruthy()
  expect(screen.queryByTestId('documentCoverPublicationIcon')).toBeNull()
  expect(screen.getByTestId('documentCoverTitle')).toHaveTextContent('Title')
  expect(screen.getByText('A description')).toBeTruthy()
  expect(screen.getByTestId('documentCoverAuthor')).toHaveTextContent('Riley')
  expect(screen.getByTestId('documentCoverPublication')).toHaveTextContent(
    'Publication',
  )
  /* The body is dark until the image's edge color is read. */
  expect(mockThemes).toEqual(['dark'])
  /* An article with its own image doesn't load the author's profile. */
  expect(mockProfileQuery).toHaveBeenCalledWith(
    expect.objectContaining({did: undefined}),
  )
})

it('reads the edge color only once its image has loaded', () => {
  render(<DocumentCover view={view} onPressCallback={() => {}} />)
  expect(mockEdgeColorOptions).toHaveBeenLastCalledWith({enabled: false})

  act(() => mockOnImageLoad?.())
  expect(mockEdgeColorOptions).toHaveBeenLastCalledWith({enabled: true})
})

it.each([
  ['#f4efe2', 'light'],
  ['#14301c', 'dark'],
])(
  'continues the image edge color %s into the body, themed %s',
  (edgeColor, themeName) => {
    mockEdgeColor = edgeColor
    render(<DocumentCover view={view} onPressCallback={() => {}} />)

    expect(screen.getByTestId('documentCover')).toHaveStyle({
      backgroundColor: edgeColor,
    })
    expect(mockThemes).toEqual([themeName])
  },
)

it('deepens a mid-tone edge color so the body takes white text', () => {
  mockEdgeColor = '#8f8288'
  render(<DocumentCover view={view} onPressCallback={() => {}} />)

  const {backgroundColor} = StyleSheet.flatten(
    screen.getByTestId('documentCover').props.style,
  )
  expect(backgroundColor).not.toBe('#8f8288')
  expect(contrastRatio(backgroundColor, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  expect(mockThemes).toEqual(['dark'])
})

it('borrows the author’s profile banner when the article has no image', () => {
  mockBanner = 'https://example.com/banner.png'
  mockEdgeColor = '#14301c'
  render(
    <DocumentCover
      view={{
        ...view,
        image: undefined,
        associatedProfiles: [author],
        publisher: {...publisher, theme, logo: 'https://example.com/logo.png'},
      }}
      onPressCallback={() => {}}
    />,
  )

  expect(mockProfileQuery).toHaveBeenCalledWith(
    expect.objectContaining({did: author.did}),
  )
  expect(screen.getByTestId('documentCoverImage')).toBeTruthy()
  /* The banner takes over from the publication's colors and corner logo. */
  expect(screen.queryByTestId('documentCoverPublicationIcon')).toBeNull()
  expect(screen.getByTestId('documentCover')).toHaveStyle({
    backgroundColor: '#14301c',
  })
})

it('keeps a card with no image, banner or colors as tall as its text', () => {
  render(
    <DocumentCover
      view={{...view, image: undefined, associatedProfiles: [author]}}
      onPressCallback={() => {}}
    />,
  )

  expect(screen.queryByTestId('documentCoverImage')).toBeNull()
  expect(screen.getByTestId('documentCover')).not.toHaveStyle({minHeight: 200})
})

it('takes the publication colors when there is no image', () => {
  render(
    <DocumentCover
      view={{
        ...view,
        image: undefined,
        publisher: {...publisher, theme, logo: 'https://example.com/logo.png'},
      }}
      onPressCallback={() => {}}
    />,
  )

  expect(screen.queryByTestId('documentCoverImage')).toBeNull()
  expect(screen.queryByTestId('documentCoverGradient')).toBeNull()
  expect(screen.getByTestId('documentCoverPublicationIcon')).toBeTruthy()
  expect(screen.getByTestId('documentCover')).toHaveStyle({
    backgroundColor: theme.accent,
    minHeight: 200,
  })
  /* Light text on the accent, so the controls use the dark theme. */
  expect(mockThemes).toEqual(['dark'])
})

it('follows the app theme without an image or publication colors', () => {
  render(
    <DocumentCover
      view={{...view, image: undefined}}
      onPressCallback={() => {}}
    />,
  )

  expect(screen.queryByTestId('documentCoverPublicationIcon')).toBeNull()
  expect(screen.queryByTestId('documentCoverAuthor')).toBeNull()
  expect(screen.queryByTestId('documentCoverPublication')).toBeNull()
  expect(mockThemes).toEqual(['light'])
})

it('names the app the article is on', () => {
  render(
    <DocumentCover
      view={{...view, providerId: 'leaflet.pub'}}
      onPressCallback={() => {}}
    />,
  )

  expect(screen.getByText(/Leaflet/)).toBeTruthy()
  expect(screen.queryByText(/on\s*Leaflet/)).toBeNull()
  expect(screen.queryByTestId('documentCoverArticleLabel')).toBeNull()
})

it.each([true, false])('shares on long press on native only: %s', isNative => {
  mockIsNative = isNative
  const onShare = jest.fn()
  const onPress = jest.fn()
  render(
    <DocumentCover
      view={view}
      onPressCallback={onPress}
      onShareCallback={onShare}
    />,
  )

  mockLongPresses.forEach(onLongPress => onLongPress())
  if (isNative) {
    expect(mockLongPresses.length).toBeGreaterThan(0)
    expect(shareUrl).toHaveBeenCalledWith(view.uri)
    expect(onShare).toHaveBeenCalledTimes(mockLongPresses.length)
  } else {
    expect(mockLongPresses).toHaveLength(0)
  }
  expect(onPress).not.toHaveBeenCalled()
})

it('leaves out the corner icon when the publication has no logo', () => {
  render(
    <DocumentCover
      view={{...view, image: undefined, publisher: {...publisher, theme}}}
      onPressCallback={() => {}}
    />,
  )

  expect(screen.queryByTestId('documentCoverPublicationIcon')).toBeNull()
  expect(screen.getByTestId('documentCover')).toHaveStyle({
    backgroundColor: theme.accent,
  })
})

it.each([undefined, 'unknown.example'])(
  'labels an article whose app is not known: %s',
  providerId => {
    render(
      <DocumentCover view={{...view, providerId}} onPressCallback={() => {}} />,
    )

    expect(screen.getByTestId('documentCoverArticleLabel')).toHaveTextContent(
      'Article',
    )
  },
)
