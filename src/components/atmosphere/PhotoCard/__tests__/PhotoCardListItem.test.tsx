import {act, render, screen} from '@testing-library/react-native'

import {GalleryViewerScope} from '#/components/atmosphere/GalleryViewer/scope'
import {type app} from '#/lexicons'
import {PhotoCardListItem} from '../PhotoCardListItem'

let mockIsWeb = false

jest.mock('@lingui/react', () => ({
  useLingui: () => ({_: (value: {message: string}) => value.message}),
}))
jest.mock('#/env', () => ({
  get IS_WEB() {
    return mockIsWeb
  },
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({
    atoms: {bg: {backgroundColor: '#000000'}, text: {}},
    palette: {white: '#fff'},
  }),
}))
jest.mock('expo-image', () => ({Image: () => null}))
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
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/atmosphere/ListItem', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    LIST_ITEM_IMAGE_SIZE: 48,
    ListItemLayout: ({
      thumbnail,
      title,
    }: {
      thumbnail: React.ReactNode
      title: React.ReactNode
    }) => (
      <View>
        {thumbnail}
        {title}
      </View>
    ),
    ListItemDetails: () => null,
    useListItemDetailsStyle: () => ({}),
  }
})
jest.mock('#/components/atmosphere/AppName', () => ({AppName: () => null}))
jest.mock('#/components/atmosphere/AtmosphereCardMenu', () => ({
  AtmosphereCardMenu: () => null,
}))
jest.mock('#/components/atmosphere/useCardAuthorPress', () => ({
  useCardAuthorPress: () => jest.fn(),
}))
jest.mock('#/components/Portal', () => ({
  Portal: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('#/components/atmosphere/GalleryViewer', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    GalleryViewer: ({gallery}: {gallery: {uri: string}}) => (
      <Text testID="galleryViewer">{gallery.uri}</Text>
    ),
  }
})

const view = {
  uri: 'https://grain.social/gallery/test',
  title: 'Weekend wander',
  description: '',
  associatedProfiles: [
    {did: 'did:plc:abcdefghijklmnopqrstuvwx', handle: 'riley.example.com'},
  ],
  items: Array.from({length: 3}, (_, index) => ({
    $type: 'app.bsky.embed.external#viewGalleryImage' as const,
    thumbnail: `https://example.com/${index}.jpg` as const,
    fullsize: `https://example.com/${index}.jpg` as const,
  })),
} satisfies app.bsky.embed.external.ViewGallery

beforeEach(() => {
  mockIsWeb = false
})

/** Presses a link the way `Link` would, returning what its `onPress` did. */
function press(testID: string) {
  const {onPress} = screen.getByTestId(testID).props as {
    onPress: (e: {preventDefault: () => void}) => unknown
  }
  let result: unknown
  act(() => {
    result = onPress({preventDefault: () => {}})
  })
  return result
}

it.each(['photoCardListItemImage', 'photoCardListItemTitle'])(
  'opens the viewer from %s inside a scope',
  testID => {
    const onPress = jest.fn()
    render(
      <GalleryViewerScope galleries={[view]}>
        <PhotoCardListItem view={view} onPressCallback={onPress} />
      </GalleryViewerScope>,
    )

    expect(press(testID)).toBe(false)
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('galleryViewer')).toHaveTextContent(view.uri)
  },
)

it('follows the link outside a scope', () => {
  const onPress = jest.fn()
  render(<PhotoCardListItem view={view} onPressCallback={onPress} />)

  expect(press('photoCardListItemImage')).not.toBe(false)
  expect(screen.getByTestId('photoCardListItemImage').props.to).toBe(view.uri)
  expect(onPress).toHaveBeenCalledTimes(1)
  expect(screen.queryByTestId('galleryViewer')).toBeNull()
})

it('follows the link for a gallery the scope leaves out', () => {
  render(
    <GalleryViewerScope galleries={[]}>
      <PhotoCardListItem view={view} />
    </GalleryViewerScope>,
  )

  expect(press('photoCardListItemTitle')).not.toBe(false)
  expect(screen.queryByTestId('galleryViewer')).toBeNull()
})

it('follows the link on web', () => {
  mockIsWeb = true
  render(
    <GalleryViewerScope galleries={[view]}>
      <PhotoCardListItem view={view} />
    </GalleryViewerScope>,
  )

  expect(press('photoCardListItemImage')).not.toBe(false)
  expect(screen.queryByTestId('galleryViewer')).toBeNull()
})
