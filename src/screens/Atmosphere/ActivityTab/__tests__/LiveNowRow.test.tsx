import {useReducedMotion, withRepeat} from 'react-native-reanimated'
import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen, within} from '@testing-library/react-native'

import {ProfileHoverCard} from '#/components/ProfileHoverCard'
import {LiveNowRow} from '../LiveNowRow'
import {type Livestream} from '../useActivityFeedQuery'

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
    useReducedMotion: jest.fn(() => false),
    useSharedValue: (initial: number) =>
      useRef({get: () => initial, set: jest.fn()}).current,
    useAnimatedStyle: (updater: () => {opacity: number}) => updater(),
    withTiming: jest.fn((value: number) => value),
    withRepeat: jest.fn((value: number) => value),
    cancelAnimation: jest.fn(),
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
jest.mock('#/screens/Atmosphere/metrics/context', () => ({
  AtmosphereContentItem: ({children}: {children: React.ReactNode}) => children,
  useAtmosphereIsActive: () => true,
  useAtmosphereMetricContext: () => ({surface: 'tab', tab: 'combined'}),
  useLogContentPress: () => mockContentPress,
  useLogProfilePress: () => mockProfilePress,
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))
jest.mock('#/view/com/util/UserAvatar', () => {
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  const {Image} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    UserAvatar: ({avatar}: {avatar?: string}) =>
      createElement(Image, {
        testID: 'liveNowAvatar',
        source: {uri: avatar},
      }),
  }
})
jest.mock('#/components/MediaInsetBorder', () => {
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    MediaInsetBorder: () =>
      createElement(View, {testID: 'liveNowMediaInsetBorder'}),
  }
})
jest.mock('#/components/ProfileHoverCard', () => ({
  ProfileHoverCard: jest.fn(
    ({children}: {children: React.ReactNode}) => children,
  ),
}))
jest.mock('expo-image', () => ({Image: () => null}))
jest.mock('#/components/atmosphere/AppName', () => {
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    AppName: ({
      children,
      allowFontScaling,
    }: {
      children: React.ReactNode
      allowFontScaling?: boolean
    }) => createElement(Text, {allowFontScaling}, children),
  }
})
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

it.each([1, 2])(
  'shows %s streams with image badges and no trailing go-live CTA',
  count => {
    setup(count)

    const thumbnails = screen.getAllByTestId('activityFeedLiveNowThumbnail')
    expect(thumbnails).toHaveLength(count)
    for (const thumbnail of thumbnails) {
      expect(
        within(thumbnail).getByTestId('liveNowMediaInsetBorder'),
      ).toBeTruthy()
      const liveLabel = within(thumbnail).queryByText('Live', {
        includeHiddenElements: true,
      })
      if (count > 1) {
        expect(liveLabel).toBeNull()
        expect(
          within(thumbnail).getByTestId('activityFeedLiveNowStatus', {
            includeHiddenElements: true,
          }),
        ).toHaveStyle({width: 20, height: 20})
      } else {
        expect(liveLabel).toHaveProp('allowFontScaling', false)
      }
      expect(
        within(thumbnail).getByTestId('activityFeedLiveNowDot', {
          includeHiddenElements: true,
        }),
      ).toBeTruthy()
      expect(
        within(thumbnail).getByText('Streamplace', {
          includeHiddenElements: true,
        }),
      ).toHaveProp('allowFontScaling', false)
    }
    expect(ProfileHoverCard).toHaveBeenCalledTimes(count)
    for (const [props] of jest.mocked(ProfileHoverCard).mock.calls) {
      expect(props.did).toBe(stream.view.associatedProfiles![0].did)
    }
    expect(withRepeat).toHaveBeenCalledTimes(count)
    expect(withRepeat).toHaveBeenCalledWith(0.35, -1, true)
    const authors = screen.getAllByTestId('activityFeedLiveNowAuthor')
    expect(authors).toHaveLength(count)
    for (const author of authors) {
      expect(within(author).getByText('Riley Rivers')).toBeTruthy()
      expect(within(author).getByTestId('liveNowAvatar')).toHaveProp('source', {
        uri: stream.view.associatedProfiles![0].avatar,
      })
    }
    expect(screen.queryByText(/That’s all for now/)).toBeNull()
    expect(screen.queryByText(/Go live on/)).toBeNull()
    expect(mockMetric).toHaveBeenCalledWith('atmosphere:liveNow:seen', {
      surface: 'tab',
      tab: 'combined',
      streamCount: count,
    })
  },
)

it('keeps the dot steady when reduced motion is enabled', () => {
  jest.mocked(useReducedMotion).mockReturnValueOnce(true)
  setup(1)

  expect(withRepeat).not.toHaveBeenCalled()
  expect(
    screen.getByTestId('activityFeedLiveNowDot', {includeHiddenElements: true}),
  ).toHaveStyle({opacity: 1})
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
