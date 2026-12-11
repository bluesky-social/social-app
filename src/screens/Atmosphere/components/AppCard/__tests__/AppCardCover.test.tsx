import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {
  fireEvent,
  render as renderComponent,
  screen,
} from '@testing-library/react-native'

import {type app as lexApp} from '#/lexicons'
import {AppCardCover} from '../AppCardCover'

const mockMetric = jest.fn()

jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric}),
}))
jest.mock('#/screens/Atmosphere/metrics/context', () => ({
  useAtmosphereMetricContext: () => ({tab: 'combined', surface: 'tab'}),
}))
jest.mock('expo-image', () => ({Image: () => null}))
jest.mock('expo-linear-gradient', () => ({LinearGradient: () => null}))
const mockTint = jest.fn<string | undefined, [string | undefined]>()
jest.mock('#/components/atmosphere/edgeColor', () => ({
  useImageTintColor: (uri: string | undefined) => mockTint(uri),
}))
jest.mock('#/components/atmosphere/AtmosphereBackground', () => ({
  AtmosphereGlowBackground: () => null,
}))
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/AvatarStack', () => ({AvatarStack: () => null}))
jest.mock('../appCategories', () => ({
  useAtmosphereAppCategories: () => [{key: 'photos', label: 'Photos'}],
}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/components/Button', () => {
  const {Pressable, Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Button: ({
      label,
      testID,
      onPress,
      children,
    }: {
      label: string
      testID?: string
      onPress?: () => void
      children?: React.ReactNode
    }) => (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint=""
        onPress={onPress}>
        {typeof children === 'string' ? <Text>{children}</Text> : children}
      </Pressable>
    ),
    ButtonText: ({children}: {children: React.ReactNode}) => children,
  }
})
const mockOpen = jest.fn()
jest.mock('#/components/Dialog', () => ({
  useDialogControl: () => ({open: mockOpen}),
}))
jest.mock('../AppDialog', () => ({AppDialog: () => null}))
jest.mock('#/components/Link', () => {
  const {Pressable, Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Link: ({
      to,
      label,
      testID,
      onPress,
      tabIndex,
      children,
    }: {
      to: string
      label: string
      testID?: string
      onPress?: () => void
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
        onPress={onPress}>
        {typeof children === 'string' ? <Text>{children}</Text> : children}
      </Pressable>
    ),
  }
})
jest.mock('#/components/atmosphere/AppThemeProvider', () => ({
  AppThemeProvider: ({children}: {children: React.ReactNode}) => children,
}))

jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({
    atoms: new Proxy({}, {get: () => ({backgroundColor: '#000000'})}),
    palette: {white: '#ffffff', contrast_800: '#cccccc'},
  }),
  ThemeProvider: ({children}: {children: React.ReactNode}) => children,
  utils: {alpha: (color: string) => color},
}))

i18n.loadAndActivate({locale: 'en', messages: {}})

function render(ui: React.ReactElement) {
  return renderComponent(<I18nProvider i18n={i18n}>{ui}</I18nProvider>)
}

const app: lexApp.bsky.unspecced.getAtmosphereApps.AppCard = {
  id: 'app',
  title: 'Test app',
  description: 'An app description',
  category: 'photos',
  url: 'https://example.com/app',
  banner: 'https://example.com/bg.jpg',
  profile: {
    did: 'did:plc:6ayddqghxhciedbaofoxkcbs',
    handle: 'app.test',
    followersCount: 42,
  },
}

const metric = {position: 0, hasSocialProof: false}
const focusProps = {
  focusRef: jest.fn(),
  tabIndex: 0 as const,
  onFocus: jest.fn(),
}

beforeEach(() => {
  jest.clearAllMocks()
})

it('shows the name, category, description and followers', () => {
  render(<AppCardCover metric={metric} app={app} />)

  expect(screen.getByText('Test app')).toBeTruthy()
  expect(screen.getByText('Photos')).toBeTruthy()
  expect(screen.getByText('An app description')).toBeTruthy()
  expect(screen.getByText('42 followers on Bluesky')).toBeTruthy()
})

it('opens the profile from the name and the details sheet from one button', () => {
  render(<AppCardCover metric={metric} app={app} focusProps={focusProps} />)

  const profile = screen.getByTestId('featuredAppProfile')
  const details = screen.getByTestId('featuredAppDetails')
  expect(profile).toHaveTextContent(/Test app/)
  expect(profile.props.accessibilityValue).toEqual({text: '/profile/app.test'})
  expect(details).toHaveTextContent('Details')

  fireEvent.press(details)
  fireEvent.press(profile)
  expect(mockOpen).toHaveBeenCalledTimes(1)
  const context = {tab: 'combined', surface: 'tab', ...metric}
  expect(mockMetric.mock.calls).toEqual([
    ['atmosphere:app:detailsOpened', context],
    ['atmosphere:app:profilePressed', {...context, source: 'featuredCard'}],
  ])
})

it('keeps the details button when the app has no website', () => {
  render(<AppCardCover metric={metric} app={{...app, url: undefined}} />)

  expect(screen.getByTestId('featuredAppDetails')).toBeTruthy()
  expect(screen.getByTestId('featuredAppProfile')).toBeTruthy()
})

it('keeps the name unlinked when the app has no profile', () => {
  render(<AppCardCover metric={metric} app={{...app, profile: undefined}} />)

  expect(screen.getByText('Test app')).toBeTruthy()
  expect(screen.queryByTestId('featuredAppProfile')).toBeNull()
  expect(screen.getByTestId('featuredAppDetails')).toBeTruthy()
})

it('renders nothing for an app without a title', () => {
  render(<AppCardCover metric={metric} app={{...app, title: ''}} />)

  expect(screen.queryByTestId('appCardCover')).toBeNull()
})

/* The backdrop is decoration, so it's hidden from accessibility. */
function hidden(testID: string) {
  return screen.getByTestId(testID, {includeHiddenElements: true})
}

it('takes its color from the logo and blends the banner into it', () => {
  mockTint.mockReturnValue('#3a1206')
  render(
    <AppCardCover
      metric={metric}
      app={{...app, logo: 'https://example.com/logo.png'}}
    />,
  )

  expect(mockTint).toHaveBeenCalledWith('https://example.com/logo.png')
  expect(hidden('appCardCoverBanner')).toHaveStyle({
    opacity: 0.6,
    mixBlendMode: 'luminosity',
  })
  expect(hidden('appCardCoverBackdrop')).toHaveStyle({
    backgroundColor: '#3a1206',
  })
  expect(screen.getByTestId('appCardCover')).toHaveStyle({minHeight: 280})
})

it('stays dark until the logo color is read', () => {
  mockTint.mockReturnValue(undefined)
  render(<AppCardCover metric={metric} app={app} />)

  expect(hidden('appCardCoverBackdrop')).toHaveStyle({
    backgroundColor: '#000000',
  })
})
