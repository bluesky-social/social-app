import {fireEvent, render, screen} from '@testing-library/react-native'

import {type app} from '#/lexicons'
import {PhotoCard} from '../index'

const mockLogPress = jest.fn()
const mockFeedback = jest.fn()
const mockAuthorPress = jest.fn()

jest.mock('@lingui/react', () => ({
  useLingui: () => ({_: (value: {message: string}) => value.message}),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({
    atoms: {bg: {backgroundColor: '#000000'}},
    palette: {white: '#fff', contrast_100: '#222', contrast_900: '#eee'},
  }),
  ThemeProvider: ({children}: {children: React.ReactNode}) => children,
  native: () => undefined,
  web: () => undefined,
  utils:
    jest.requireActual<typeof import('@bsky.app/alf')>('@bsky.app/alf').utils,
}))
jest.mock('react-native-reanimated', () => ({useReducedMotion: () => false}))
jest.mock('expo-image', () => ({Image: () => null}))
jest.mock('expo-linear-gradient', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {LinearGradient: View}
})
jest.mock('#/components/atmosphere/PhotoCard/Blur', () => ({
  PhotoCardBlur: () => null,
}))
jest.mock('#/components/Link', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Link: View, InlineLinkText: View}
})
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))
jest.mock('#/view/com/util/UserAvatar', () => ({
  PreviewableUserAvatar: () => null,
}))
jest.mock('#/screens/Atmosphere/feedback', () => ({
  useAtmosphereFeedback: () => mockFeedback,
}))
jest.mock('#/screens/Atmosphere/metrics/context', () => ({
  useLogContentPress: () => mockLogPress,
}))
jest.mock('#/components/atmosphere/useCardAuthorPress', () => ({
  useCardAuthorPress: () => mockAuthorPress,
}))
jest.mock('#/components/atmosphere/Likes/KnownLikers', () => ({
  KnownLikers: () => null,
}))
jest.mock('#/components/atmosphere/Likes/LikeButton', () => ({
  LikeButton: () => null,
}))
jest.mock('#/components/atmosphere/AtmosphereCardMenu', () => ({
  AtmosphereCardMenu: () => null,
}))
jest.mock('#/components/atmosphere/AtmosphereShareMenu', () => ({
  AtmosphereShareMenu: () => null,
}))

const author = {
  did: 'did:plc:abcdefghijklmnopqrstuvwx',
  handle: 'riley.example.com',
  displayName: 'Riley Rivers',
} satisfies app.bsky.actor.defs.ProfileViewBasic

const view = {
  uri: 'https://grain.social/gallery/test',
  title: 'Weekend wander',
  description: 'An afternoon outside',
  createdAt: '2026-12-03T12:00:00.000Z',
  associatedProfiles: [author],
  items: Array.from({length: 6}, (_, index) => ({
    $type: 'app.bsky.embed.external#viewGalleryImage' as const,
    thumbnail: `https://example.com/${index}.jpg` as const,
    fullsize: `https://example.com/${index}.jpg` as const,
    aspectRatio: {width: 3, height: 4},
  })),
} satisfies app.bsky.embed.external.ViewGallery

beforeEach(() => jest.clearAllMocks())

it.each([
  {returned: 6, total: 6, remaining: '+2'},
  {returned: 4, total: 4, remaining: undefined},
  {returned: 3, total: 12, remaining: '+9'},
  {returned: 1, total: 1, remaining: undefined},
])(
  'counts unseen photos without counting the cover twice: $returned / $total',
  ({returned, total, remaining}) => {
    render(
      <PhotoCard
        view={{
          ...view,
          items: view.items.slice(0, returned),
          photoCount: total,
        }}
      />,
    )

    const stack = screen.queryByTestId('photoCardStack', {
      includeHiddenElements: true,
    })
    if (total === 1) {
      expect(stack).toBeNull()
    } else {
      expect(stack).toBeTruthy()
    }
    if (remaining) {
      expect(
        screen.getByText(remaining, {includeHiddenElements: true}),
      ).toBeTruthy()
    } else {
      expect(
        screen.queryByTestId('photoCardRemaining', {
          includeHiddenElements: true,
        }),
      ).toBeNull()
    }
  },
)

it('keeps profile actions separate from gallery clicks', () => {
  const onPress = jest.fn()
  render(<PhotoCard view={view} onPressCallback={onPress} />)

  fireEvent.press(screen.getByTestId('photoCardAuthor'))
  expect(mockAuthorPress).toHaveBeenCalledWith(author.did)
  expect(mockLogPress).not.toHaveBeenCalled()
  expect(mockFeedback).not.toHaveBeenCalled()
  expect(onPress).not.toHaveBeenCalled()

  fireEvent.press(screen.getByTestId('photoCardCover'))
  expect(mockLogPress).toHaveBeenCalledTimes(1)
  expect(onPress).toHaveBeenCalledTimes(1)
  expect(mockFeedback).toHaveBeenCalledTimes(1)
  expect(mockFeedback).toHaveBeenCalledWith(
    'app.bsky.feed.defs#clickthroughItem',
  )
})
