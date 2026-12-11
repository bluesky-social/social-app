import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {type FeaturedApp} from '#/screens/Atmosphere/data/exploreData'
import {AvatarStack} from '#/components/AvatarStack'
import {FeaturedAppsInterstitial} from '../FeaturedAppsInterstitial'

const mockMetric = jest.fn()
const mockGalleryFocus = {focusRef: jest.fn(), tabIndex: 0, onFocus: jest.fn()}
let mockIsPending = false
let mockApps: FeaturedApp[] = []

jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric}),
}))
jest.mock('#/screens/Atmosphere/metrics/context', () => ({
  useAtmosphereMetricContext: () => ({tab: 'combined', surface: 'tab'}),
}))
jest.mock('#/screens/Atmosphere/data/useAtmosphereExploreQuery', () => ({
  useAtmosphereExploreQuery: () => ({data: {}, isPending: mockIsPending}),
}))
jest.mock('#/screens/Atmosphere/data/useAtmosphereAppsQuery', () => ({
  useAtmosphereAppsQuery: () => ({data: {}, isPending: false}),
}))
jest.mock('#/screens/Atmosphere/data/exploreData', () => ({
  getAtmosphereExploreApps: () => mockApps,
  getAtmosphereApps: () =>
    Array.from({length: 97}, (_, i) => ({id: `app${i}`, title: `App ${i}`})),
}))
jest.mock('#/screens/Atmosphere/metrics/apps', () => ({
  getAppMetric: ({position}: {position: number}) => ({
    position,
    hasSocialProof: false,
  }),
}))
jest.mock('expo-image', () => ({Image: () => null}))
jest.mock('#/components/AvatarStack', () => ({
  AvatarStack: jest.fn(() => null),
}))
jest.mock('#/components/atmosphere/AppThemeProvider', () => ({
  AppThemeProvider: ({children}: {children: React.ReactNode}) => children,
}))

jest.mock('#/alf', () => ({
  atoms: new Proxy(
    {text_sm: {fontSize: 14}},
    {get: (target, key) => target[key as keyof typeof target] ?? {}},
  ),
  useTheme: () => ({
    atoms: new Proxy({}, {get: () => ({})}),
    palette: {primary_500: '#0085ff'},
  }),
  ThemeProvider: ({children}: {children: React.ReactNode}) => children,
  utils: {alpha: (color: string) => color},
}))
jest.mock('expo-linear-gradient', () => ({LinearGradient: () => null}))
jest.mock('#/components/atmosphere/edgeColor', () => ({
  useImageTintColor: () => undefined,
}))
jest.mock('#/components/atmosphere/AtmosphereBackground', () => ({
  AtmosphereGlowBackground: () => null,
}))
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/Gallery', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Bleed: ({children}: {children: React.ReactNode}) => children,
    Root: ({
      children,
      testID,
    }: {
      children: React.ReactNode
      testID?: string
    }) => <View testID={testID}>{children}</View>,
    Item: ({
      children,
    }: {
      children: (focus: typeof mockGalleryFocus) => React.ReactNode
    }) => children(mockGalleryFocus),
  }
})
jest.mock('#/components/Skeleton', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Block: View, Col: View, Text: View, Row: View, Circle: View}
})
jest.mock('#/components/icons/Arrow', () => ({
  ArrowRight_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/icons/ChainLink', () => ({
  ChainLink_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/icons/Square', () => ({
  SquareArrowTopRight_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/icons/Window', () => ({
  Window_Stroke2_Corner2_Rounded: () => null,
}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/components/Link', () => {
  const {Pressable} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Link: ({
      to,
      label,
      testID,
      onPress,
      onFocus,
      tabIndex,
      children,
    }: {
      to: string
      label: string
      testID?: string
      onPress?: () => void
      onFocus?: () => void
      tabIndex?: -1 | 0
      children?: React.ReactNode
    }) => (
      <Pressable
        testID={testID}
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityHint=""
        accessibilityValue={{text: to}}
        tabIndex={tabIndex}
        onFocus={onFocus}
        onPress={onPress}>
        {children}
      </Pressable>
    ),
  }
})
jest.mock('#/components/Button', () => {
  const {Pressable} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Button: ({
      children,
      label,
      testID,
      onPress,
      onFocus,
      tabIndex,
    }: {
      children:
        React.ReactNode | ((state: {hovered: boolean}) => React.ReactNode)
      label: string
      testID?: string
      onPress: () => void
      onFocus?: () => void
      tabIndex?: -1 | 0
    }) => (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint=""
        tabIndex={tabIndex}
        onFocus={onFocus}
        onPress={onPress}>
        {typeof children === 'function' ? children({hovered: false}) : children}
      </Pressable>
    ),
    ButtonText: ({children}: {children: React.ReactNode}) => children,
    ButtonIcon: () => null,
  }
})

const mockOpen = jest.fn()
jest.mock('#/components/Dialog', () => ({
  useDialogControl: () => ({open: mockOpen}),
}))
jest.mock('#/screens/Atmosphere/components/AppCard/AppDialog', () => ({
  AppDialog: () => null,
}))

i18n.loadAndActivate({locale: 'en', messages: {}})

function renderInterstitial(onPressSeeMore?: () => void) {
  return render(
    <I18nProvider i18n={i18n}>
      <FeaturedAppsInterstitial onPressSeeMore={onPressSeeMore} />
    </I18nProvider>,
  )
}

const app: FeaturedApp = {
  id: 'app',
  title: 'Test app',
  url: 'https://example.com/app',
  backgroundImage: 'https://example.com/bg.jpg',
  profile: {
    did: 'did:plc:6ayddqghxhciedbaofoxkcbs',
    handle: 'app.test',
    followersCount: 42,
    viewer: {
      knownFollowers: {
        count: 1,
        followers: [{did: 'did:plc:follower', handle: 'follower.test'}],
      },
    },
  },
}

beforeEach(() => {
  jest.clearAllMocks()
  mockIsPending = false
  mockApps = [app]
})

it('ends the carousel with a card that opens all apps', () => {
  const onPressSeeMore = jest.fn()
  renderInterstitial(onPressSeeMore)

  expect(screen.getByRole('header')).toHaveTextContent('Featured apps')
  expect(screen.getByText('View more apps')).toBeTruthy()
  expect(screen.getByText('90+ apps in the Atmosphere')).toBeTruthy()

  fireEvent.press(screen.getByRole('button', {name: 'View all apps'}))

  expect(onPressSeeMore).toHaveBeenCalledTimes(1)
  expect(mockMetric).toHaveBeenCalledWith('atmosphere:section:seeMore', {
    tab: 'combined',
    surface: 'tab',
    section: 'apps',
    destinationTab: 'apps',
  })
})

it('shows the header but no end card while pending', () => {
  mockIsPending = true
  renderInterstitial(jest.fn())

  expect(screen.getByRole('header')).toHaveTextContent('Featured apps')
  expect(screen.queryByRole('button')).toBeNull()
})

it('preserves card content, links, focus, and metrics', () => {
  renderInterstitial()

  expect(screen.getByTestId('atmosphereAppsGallery')).toBeTruthy()
  expect(screen.getByText('Test app')).toBeTruthy()
  expect(screen.getByText('42 followers on Bluesky')).toBeTruthy()
  expect(jest.mocked(AvatarStack).mock.lastCall?.[0]).toEqual({
    profiles: app.profile!.viewer!.knownFollowers!.followers,
    size: 18,
  })

  const details = screen.getByRole('button', {
    name: 'View details for Test app',
  })
  const profile = screen.getByRole('link', {name: 'View Test app profile'})
  expect(details).toHaveTextContent('Details')
  expect(profile.props.accessibilityValue).toEqual({text: '/profile/app.test'})
  expect(details.props.tabIndex).toBe(0)
  expect(profile.props.tabIndex).toBe(0)
  fireEvent(details, 'focus')
  expect(mockGalleryFocus.onFocus).toHaveBeenCalledTimes(1)

  fireEvent.press(details)
  fireEvent.press(profile)
  expect(mockOpen).toHaveBeenCalledTimes(1)
  const context = {
    tab: 'combined',
    surface: 'tab',
    position: 0,
    hasSocialProof: true,
  }
  expect(mockMetric.mock.calls).toEqual([
    ['atmosphere:app:detailsOpened', context],
    ['atmosphere:app:profilePressed', {...context, source: 'featuredCard'}],
  ])
})

it('omits View all without a navigation callback', () => {
  renderInterstitial()

  expect(screen.getByRole('header')).toHaveTextContent('Featured apps')
  expect(screen.queryByRole('button', {name: 'View all apps'})).toBeNull()
})

it('hides an empty loaded interstitial', () => {
  mockApps = []
  renderInterstitial(jest.fn())

  expect(screen.queryByTestId('activityFeedFeaturedApps')).toBeNull()
})
