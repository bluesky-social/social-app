import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {LiveNowRow} from '#/screens/Atmosphere/ActivityTab/components/LiveNowRow'
import {type Livestream} from '#/screens/Atmosphere/ActivityTab/data/useActivityFeedQuery'

const mockMetric = jest.fn()
const mockContentPress = jest.fn()
const mockProfilePress = jest.fn()

jest.mock('react-native-reanimated', () => {
  const {useRef} = jest.requireActual<typeof import('react')>('react')
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    __esModule: true,
    default: {View},
    useReducedMotion: () => false,
    useSharedValue: (initial: number) =>
      useRef({get: () => initial, set: jest.fn()}).current,
    useAnimatedStyle: (updater: () => {opacity: number}) => updater(),
    withTiming: (value: number) => value,
    withRepeat: (value: number) => value,
    cancelAnimation: () => {},
  }
})
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({
    atoms: new Proxy({}, {get: () => ({})}),
    palette: {negative_500: '#e53935'},
  }),
}))
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric}),
}))
jest.mock('#/components/atmosphere/metrics/context', () => ({
  AtmosphereContentItem: ({children}: {children: React.ReactNode}) => children,
  useAtmosphereIsActive: () => true,
  useAtmosphereMetricContext: () => ({surface: 'tab', tab: 'combined'}),
  useLogContentPress: () => mockContentPress,
  useLogProfilePress: () => mockProfilePress,
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))
jest.mock('#/view/com/util/UserAvatar', () => ({UserAvatar: () => null}))
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/ProfileHoverCard', () => ({
  ProfileHoverCard: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('expo-image', () => ({Image: () => null}))
jest.mock('#/components/atmosphere/AppName', () => ({
  AppName: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/components/Link', () => {
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  const {Pressable, Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Link: ({label, ...props}: {label: string}) =>
      createElement(Pressable, {...props, accessibilityLabel: label}),
    InlineLinkText: Text,
  }
})
jest.mock('#/components/Gallery', () => ({
  Bleed: ({children}: {children: React.ReactNode}) => children,
  Root: ({children}: {children: React.ReactNode}) => children,
  Item: ({children}: {children: (props: object) => React.ReactNode}) =>
    children({}),
  useItemCursorStyle: () => undefined,
}))

const stream: Livestream = {
  type: 'livestream',
  view: {
    uri: 'https://stream.place/preview',
    title: 'Building the VOD player',
    description: '',
    active: true,
    associatedProfiles: [
      {
        did: 'did:plc:abcdefghijklmnopqrstuvwx',
        handle: 'riley.example.com',
        displayName: 'Riley Rivers',
        avatar: 'https://example.com/avatar.jpg',
      },
    ],
  },
}
const streams: Livestream[] = [
  stream,
  {
    ...stream,
    view: {...stream.view, uri: 'https://stream.place/second', title: 'Coffee'},
  },
]

function setup(count: number) {
  const i18n = setupI18n({locale: 'en', messages: {en: {}}})
  render(
    <I18nProvider i18n={i18n}>
      <LiveNowRow livestreams={streams.slice(0, count)} />
    </I18nProvider>,
  )
}

beforeEach(() => {
  jest.clearAllMocks()
})

it('stays hidden and does not log an impression when no streams are live', () => {
  setup(0)

  expect(screen.queryByTestId('activityFeedLiveNowRow')).toBeNull()
  expect(mockMetric).not.toHaveBeenCalled()
})

it.each([1, 2])('shows %s live streams and logs one impression', count => {
  setup(count)

  expect(screen.getAllByTestId('activityFeedLiveNowThumbnail')).toHaveLength(
    count,
  )
  expect(screen.getAllByText('Riley Rivers')).toHaveLength(count)
  expect(mockMetric).toHaveBeenCalledTimes(1)
  expect(mockMetric).toHaveBeenCalledWith(
    'atmosphere:interstitial:liveNow:seen',
    {
      surface: 'tab',
      tab: 'combined',
      streamCount: count,
    },
  )
})

it('keeps stream and profile presses separate', () => {
  setup(1)

  fireEvent.press(screen.getByTestId('activityFeedLiveNowThumbnail'))
  expect(mockContentPress).toHaveBeenCalledTimes(1)
  expect(mockProfilePress).not.toHaveBeenCalled()

  fireEvent.press(screen.getByText(/@riley\.example\.com/))
  expect(mockProfilePress).toHaveBeenCalledWith(
    stream.view.associatedProfiles![0].did,
  )
  expect(mockContentPress).toHaveBeenCalledTimes(1)
})
