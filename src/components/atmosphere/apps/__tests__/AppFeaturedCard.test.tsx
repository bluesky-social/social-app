import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {
  fireEvent,
  render as renderComponent,
  screen,
} from '@testing-library/react-native'

import {ThemeProvider} from '#/alf'
import {AppFeaturedCard} from '#/components/atmosphere/apps/AppFeaturedCard'
import {AvatarStack} from '#/components/AvatarStack'
import {type app as lexApp} from '#/lexicons'

const mockMetric = jest.fn()
const mockOpenDialog = jest.fn()

jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric}),
}))
jest.mock('#/components/atmosphere/metrics/context', () => ({
  useAtmosphereMetricContext: () => ({tab: 'combined', surface: 'tab'}),
}))
jest.mock('#/components/Dialog', () => ({
  useDialogControl: () => ({open: mockOpenDialog}),
}))
jest.mock('../AppDialog', () => ({AppDialog: () => null}))
jest.mock('expo-linear-gradient', () => ({LinearGradient: () => null}))
jest.mock('react-native-reanimated', () => ({useReducedMotion: () => true}))
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/atmosphere/AppThemeProvider', () => ({
  AppThemeProvider: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('expo-image', () => ({Image: () => null}))
jest.mock('../AppBanner', () => ({AppBanner: () => null}))
jest.mock('#/components/AvatarStack', () => ({
  AvatarStack: jest.fn(() => null),
}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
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
      style,
    }: {
      children:
        | React.ReactNode
        | ((state: {hovered: boolean; pressed: boolean}) => React.ReactNode)
      label: string
      testID?: string
      onPress: () => void
      style?: object
    }) => (
      <Pressable
        testID={testID}
        style={style}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint=""
        onPress={onPress}>
        {typeof children === 'function'
          ? children({hovered: false, pressed: false})
          : children}
      </Pressable>
    ),
  }
})
jest.mock('#/alf', () => {
  const {createContext, useContext} =
    jest.requireActual<typeof import('react')>('react')
  const ThemeContext = createContext<'light' | 'dark' | 'dim'>('light')
  return {
    atoms: new Proxy({}, {get: () => ({})}),
    useTheme: (override?: 'light' | 'dark' | 'dim') => {
      const contextName = useContext(ThemeContext)
      const name = override ?? contextName
      const color = {light: '#111111', dark: '#eeeeee', dim: '#dddddd'}[name]
      return {
        name,
        atoms: new Proxy({}, {get: () => ({color, backgroundColor: color})}),
        palette: new Proxy({}, {get: () => color}),
      }
    },
    utils: {alpha: (color: string) => color},
    web: () => undefined,
    ThemeProvider: ({
      theme,
      children,
    }: {
      theme: 'light' | 'dark' | 'dim'
      children: React.ReactNode
    }) => (
      <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
    ),
  }
})

i18n.loadAndActivate({locale: 'en', messages: {}})

function render(ui: React.ReactElement) {
  return renderComponent(<I18nProvider i18n={i18n}>{ui}</I18nProvider>)
}

const app: lexApp.bsky.unspecced.getAtmosphereApps.AppCard = {
  id: 'app',
  title: 'Test app',
  description: 'An app description',
  url: 'https://example.com/app',
  banner: 'https://example.com/bg.jpg',
  profile: {did: 'did:plc:6ayddqghxhciedbaofoxkcbs', handle: 'app.test'},
}

const metric = {position: 0, hasSocialProof: false}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('AppFeaturedCard', () => {
  it.each(['light', 'dark', 'dim'] as const)(
    'draws on the dark theme in the %s theme',
    theme => {
      render(
        <ThemeProvider theme={theme}>
          <AppFeaturedCard metric={metric} app={app} />
        </ThemeProvider>,
      )

      expect(screen.getByText(app.description!)).toHaveStyle({
        color: '#eeeeee',
      })
    },
  )

  it.each([
    [0, '0 followers on Bluesky'],
    [1, '1 follower on Bluesky'],
    [42, '42 followers on Bluesky'],
  ])('shows the total follower count: %s', (followersCount, label) => {
    render(
      <AppFeaturedCard
        metric={metric}
        app={{
          ...app,
          profile: {
            ...app.profile!,
            followersCount,
            viewer: {knownFollowers: {count: 2, followers: []}},
          },
        }}
      />,
    )

    expect(screen.getByText(label)).toBeTruthy()
    expect(screen.queryByText(/followers you know/)).toBeNull()
    expect(AvatarStack).not.toHaveBeenCalled()
  })

  it.each([42, undefined])(
    'keeps the known-follower facepile with a total count of %s',
    followersCount => {
      const followers = Array.from({length: 4}, (_, index) => ({
        did: `did:plc:follower${index}` as const,
        handle: `follower${index}.test` as const,
      }))
      render(
        <AppFeaturedCard
          metric={metric}
          app={{
            ...app,
            overlayColor: '#223344',
            profile: {
              ...app.profile!,
              followersCount,
              viewer: {knownFollowers: {count: 4, followers}},
            },
          }}
        />,
      )

      expect(jest.mocked(AvatarStack).mock.lastCall?.[0]).toEqual({
        profiles: followers.slice(0, 3),
        size: 18,
        // Ringed in the card's color.
        backgroundColor: '#223344',
      })
      if (followersCount != null) {
        expect(screen.getByText('42 followers on Bluesky')).toBeTruthy()
      } else {
        expect(screen.queryByText(/followers? on Bluesky/)).toBeNull()
      }
    },
  )

  it('hides the follower count when it is unavailable', () => {
    render(<AppFeaturedCard metric={metric} app={app} />)

    expect(screen.queryByText(/followers? on Bluesky/)).toBeNull()
  })

  it.each([
    ['#3366ff', '#3366ff'],
    ['red', '#eeeeee'],
    [undefined, '#eeeeee'],
  ])('colors the card with overlayColor %s', (overlayColor, color) => {
    render(<AppFeaturedCard metric={metric} app={{...app, overlayColor}} />)

    expect(screen.getByTestId('appCard')).toHaveStyle({backgroundColor: color})
  })

  it.each([
    ['a light', '#ffee88', '#111111'],
    ['a dark', '#223344', '#eeeeee'],
  ])('picks legible text on %s overlayColor', (_, overlayColor, color) => {
    render(<AppFeaturedCard metric={metric} app={{...app, overlayColor}} />)

    expect(screen.getByText(app.description!)).toHaveStyle({color})
  })

  it('opens the details dialog and logs it', () => {
    render(<AppFeaturedCard metric={metric} app={app} />)

    fireEvent.press(
      screen.getByRole('button', {name: 'View details for Test app'}),
    )
    expect(mockOpenDialog).toHaveBeenCalledTimes(1)
    expect(mockMetric).toHaveBeenCalledWith(
      'atmosphere:appCard:detailsOpened',
      {
        tab: 'combined',
        surface: 'tab',
        ...metric,
      },
    )
  })
})
