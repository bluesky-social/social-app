import {Pressable, Text} from 'react-native'
import {act, fireEvent, render, screen} from '@testing-library/react-native'

import {
  GalleryViewerScope,
  useGalleryViewer,
  useOpenGalleryViewer,
} from '#/components/atmosphere/GalleryViewer/scope'
import {type app} from '#/lexicons'

let mockIsWeb = false

jest.mock('#/env', () => ({
  get IS_WEB() {
    return mockIsWeb
  },
}))
jest.mock('#/components/atmosphere/GalleryViewer', () => {
  const {Pressable: MockPressable, Text: MockText} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    GalleryViewer: ({
      galleries,
      initialUri,
      onClose,
    }: {
      galleries: {uri: string}[]
      initialUri: string
      onClose: () => void
    }) => (
      <MockPressable testID="galleryViewer" onPress={onClose}>
        <MockText testID="galleryViewerInitialUri">{initialUri}</MockText>
        <MockText testID="galleryViewerCount">{galleries.length}</MockText>
      </MockPressable>
    ),
  }
})

function gallery(
  uri: `${string}:${string}`,
  imageCount = 2,
): app.bsky.embed.external.ViewGallery {
  return {
    uri,
    title: '',
    description: '',
    items: Array.from({length: imageCount}, (_, index) => ({
      $type: 'app.bsky.embed.external#viewGalleryImage' as const,
      thumbnail: `https://example.com/${index}.jpg` as const,
      fullsize: `https://example.com/${index}.jpg` as const,
    })),
  }
}

const first = gallery('https://grain.social/gallery/first')
const second = gallery('https://grain.social/gallery/second')
const empty = gallery('https://grain.social/gallery/empty', 0)

let viewer: ReturnType<typeof useGalleryViewer>

function Probe() {
  viewer = useGalleryViewer()
  return <Text testID="probe">{viewer ? 'scoped' : 'unscoped'}</Text>
}

function OpenButton({uri}: {uri: string}) {
  const open = useOpenGalleryViewer(uri)
  return (
    <Pressable testID={`open:${uri}`} accessibilityRole="button" onPress={open}>
      <Text>{open ? 'opens viewer' : 'follows link'}</Text>
    </Pressable>
  )
}

beforeEach(() => {
  mockIsWeb = false
  viewer = undefined
})

describe('useGalleryViewer', () => {
  it('is undefined outside a scope', () => {
    render(<Probe />)
    expect(viewer).toBeUndefined()
  })

  it('is undefined on web, even inside a scope', () => {
    mockIsWeb = true
    render(
      <GalleryViewerScope galleries={[first]}>
        <Probe />
      </GalleryViewerScope>,
    )
    expect(viewer).toBeUndefined()
    expect(screen.queryByTestId('galleryViewer')).toBeNull()
  })

  it('opens the viewer on the requested gallery, and closes it', () => {
    render(
      <GalleryViewerScope galleries={[first, second]}>
        <Probe />
      </GalleryViewerScope>,
    )
    expect(screen.queryByTestId('galleryViewer')).toBeNull()

    act(() => viewer?.open(second.uri))
    expect(screen.getByTestId('galleryViewerInitialUri')).toHaveTextContent(
      second.uri,
    )
    expect(screen.getByTestId('galleryViewerCount')).toHaveTextContent('2')

    fireEvent.press(screen.getByTestId('galleryViewer'))
    expect(screen.queryByTestId('galleryViewer')).toBeNull()
  })

  it('does nothing for a gallery that is not in the scope', () => {
    render(
      <GalleryViewerScope galleries={[first]}>
        <Probe />
      </GalleryViewerScope>,
    )
    act(() => viewer?.open('https://grain.social/gallery/unknown'))
    expect(screen.queryByTestId('galleryViewer')).toBeNull()
  })

  it('does nothing for a gallery with no photos to show', () => {
    render(
      <GalleryViewerScope galleries={[first, empty]}>
        <Probe />
      </GalleryViewerScope>,
    )
    act(() => viewer?.open(empty.uri))
    expect(screen.queryByTestId('galleryViewer')).toBeNull()
  })
})

describe('useOpenGalleryViewer', () => {
  it('is undefined outside a scope', () => {
    render(<OpenButton uri={first.uri} />)
    expect(screen.getByText('follows link')).toBeTruthy()
  })

  it('is undefined on web', () => {
    mockIsWeb = true
    render(
      <GalleryViewerScope galleries={[first]}>
        <OpenButton uri={first.uri} />
      </GalleryViewerScope>,
    )
    expect(screen.getByText('follows link')).toBeTruthy()
  })

  /*
   * Feeds leave blurred galleries out of the scope, so once the user reveals
   * one, its card keeps following the link rather than doing nothing.
   */
  it('is undefined for a gallery the scope does not include', () => {
    render(
      <GalleryViewerScope galleries={[first]}>
        <OpenButton uri={second.uri} />
      </GalleryViewerScope>,
    )
    expect(screen.getByText('follows link')).toBeTruthy()
  })

  it('opens the viewer on that gallery', () => {
    render(
      <GalleryViewerScope galleries={[first, second]}>
        <OpenButton uri={first.uri} />
      </GalleryViewerScope>,
    )
    fireEvent.press(screen.getByTestId(`open:${first.uri}`))
    expect(screen.getByTestId('galleryViewerInitialUri')).toHaveTextContent(
      first.uri,
    )
  })
})
