import {BackHandler} from 'react-native'
import {fireEvent, render, screen, within} from '@testing-library/react-native'

import {GalleryViewer} from '#/components/atmosphere/GalleryViewer'
import {type app} from '#/lexicons'

jest.mock('@lingui/react', () => {
  const interpolate = ({
    message,
    values = {},
  }: {
    message: string
    values?: Record<string, unknown>
  }) => message.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key]))
  return {
    useLingui: () => ({_: interpolate}),
    Trans: interpolate,
  }
})
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  tokens: {space: new Proxy({}, {get: () => 0})},
  useTheme: () => ({
    atoms: {text_contrast_medium: {}},
    palette: {white: '#ffffff', black: '#000000'},
  }),
  ThemeProvider: ({children}: {children: React.ReactNode}) => children,
  utils:
    jest.requireActual<typeof import('@bsky.app/alf')>('@bsky.app/alf').utils,
}))
jest.mock('#/alf/util/systemUI', () => ({setSystemUITheme: jest.fn()}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}))
jest.mock('react-native-pager-view', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {__esModule: true, default: View}
})
jest.mock('expo-image', () => ({Image: () => null}))
jest.mock('expo-status-bar', () => ({StatusBar: () => null}))
jest.mock('expo-linear-gradient', () => ({LinearGradient: () => null}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/components/Link', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Link: View}
})
jest.mock('#/components/Button', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {ButtonText: Text}
})
jest.mock('#/components/Lightbox/chrome/CircleChromeButton', () => {
  const {Pressable} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    CircleChromeButton: ({
      label,
      onPress,
      testID,
    }: {
      label: string
      onPress: () => void
      testID: string
    }) => (
      <Pressable
        testID={testID}
        accessibilityLabel={label}
        accessibilityHint=""
        onPress={onPress}
      />
    ),
  }
})
jest.mock('#/components/atmosphere/Likes/LikeButton', () => ({
  LikeButton: () => null,
}))
jest.mock('#/components/atmosphere/AppName', () => ({
  AppName: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('#/view/com/util/UserAvatar', () => ({UserAvatar: () => null}))
jest.mock('#/view/com/util/TimeElapsed', () => ({
  TimeElapsed: ({
    children,
  }: {
    children: (props: {timeElapsed: string}) => React.ReactNode
  }) => children({timeElapsed: '3h ago'}),
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))

const author = {
  did: 'did:plc:abcdefghijklmnopqrstuvwx',
  handle: 'riley.example.com',
  displayName: 'Riley Rivers',
} satisfies app.bsky.actor.defs.ProfileViewBasic

function gallery(
  name: string,
  imageCount: number,
): app.bsky.embed.external.ViewGallery {
  return {
    uri: `https://grain.social/gallery/${name}`,
    providerId: 'grain.social',
    title: `${name} title`,
    description: '',
    createdAt: '2026-12-03T12:00:00.000Z',
    associatedProfiles: [author],
    items: Array.from({length: imageCount}, (_, index) => ({
      $type: 'app.bsky.embed.external#viewGalleryImage' as const,
      thumbnail: `https://example.com/${name}/${index}.jpg` as const,
      fullsize: `https://example.com/${name}/${index}.jpg` as const,
    })),
  }
}

const onClose = jest.fn()

beforeEach(() => jest.clearAllMocks())

function activePage() {
  return within(screen.getByTestId('galleryViewerActivePage'))
}

it('shows progress and the count for a gallery with several photos', () => {
  const galleries = [gallery('first', 3), gallery('second', 2)]
  render(
    <GalleryViewer
      galleries={galleries}
      initialUri={galleries[1].uri}
      onClose={onClose}
    />,
  )

  expect(activePage().getByTestId('galleryViewerCount')).toHaveTextContent(
    '1 / 2',
  )
  expect(
    activePage().getByTestId('galleryViewerProgress', {
      includeHiddenElements: true,
    }),
  ).toBeTruthy()
  expect(activePage().getByTestId('galleryViewerCaption')).toHaveTextContent(
    'second title',
  )
  expect(activePage().getByTestId('galleryViewerAuthor')).toHaveTextContent(
    'Riley Rivers',
  )
  expect(activePage().getByText('Open in Grain')).toBeTruthy()
  expect(activePage().getByTestId('galleryViewerOpen').props.to).toBe(
    galleries[1].uri,
  )
  expect(
    screen.getByTestId('galleryViewerPagerIndicator', {
      includeHiddenElements: true,
    }),
  ).toBeTruthy()
})

it('shows no paging affordances for one gallery with one photo', () => {
  const only = gallery('only', 1)
  render(
    <GalleryViewer
      galleries={[only]}
      initialUri={only.uri}
      onClose={onClose}
    />,
  )

  expect(screen.queryByTestId('galleryViewerCount')).toBeNull()
  expect(
    screen.queryByTestId('galleryViewerProgress', {
      includeHiddenElements: true,
    }),
  ).toBeNull()
  expect(
    screen.queryByTestId('galleryViewerPagerIndicator', {
      includeHiddenElements: true,
    }),
  ).toBeNull()
  expect(screen.getByTestId('galleryViewerPager').props.scrollEnabled).toBe(
    false,
  )
  expect(screen.getByTestId('galleryViewerPhotos').props.scrollEnabled).toBe(
    false,
  )
})

it('skips galleries without photos', () => {
  const galleries = [gallery('empty', 0), gallery('full', 2)]
  render(
    <GalleryViewer
      galleries={galleries}
      initialUri={galleries[1].uri}
      onClose={onClose}
    />,
  )

  expect(activePage().getByTestId('galleryViewerCaption')).toHaveTextContent(
    'full title',
  )
  expect(
    screen.queryByTestId('galleryViewerPagerIndicator', {
      includeHiddenElements: true,
    }),
  ).toBeNull()
})

it('closes from the close button', () => {
  const only = gallery('only', 2)
  render(
    <GalleryViewer
      galleries={[only]}
      initialUri={only.uri}
      onClose={onClose}
    />,
  )

  fireEvent.press(screen.getByLabelText('Close gallery'))
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('closes on Android back, and stops the back press there', () => {
  const addEventListener = jest.spyOn(BackHandler, 'addEventListener')
  const only = gallery('only', 2)
  render(
    <GalleryViewer
      galleries={[only]}
      initialUri={only.uri}
      onClose={onClose}
    />,
  )

  const [event, handler] = addEventListener.mock.calls.at(-1)!
  expect(event).toBe('hardwareBackPress')
  expect(handler({type: 'hardwareBackPress', timeStamp: 0})).toBe(true)
  expect(onClose).toHaveBeenCalledTimes(1)
})
