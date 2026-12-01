import {fireEvent, render, screen} from '@testing-library/react-native'

import {
  type AtmosphereFeedbackForContent,
  AtmosphereFeedbackProvider,
} from '#/screens/Atmosphere/feedback'
import {type ItemFocusProps} from '#/components/Gallery'
import {type app} from '#/lexicons'
import {PhotoGallery} from '../PhotoGallery'

const mockMetric = jest.fn()
jest.mock('#/features/feedFeedback', () => ({useFeedFeedbackCore: jest.fn()}))
jest.mock('#/state/session', () => ({
  useSession: () => ({hasSession: false}),
}))
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric}),
}))
jest.mock('@lingui/react', () => ({
  useLingui: () => ({_: (value: {message: string}) => value.message}),
}))
jest.mock('#/env', () => ({
  IS_WEB: true,
  IS_ANDROID: false,
  IS_NATIVE: true,
  IS_WEB_SAFARI: false,
}))
jest.mock('#/state/a11y', () => ({
  useA11y: () => ({screenReaderEnabled: false}),
}))
jest.mock('#/view/shell/BlockDrawerGesture', () => ({
  BlockDrawerGesture: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  tokens: {space: {lg: 16}},
  web: () => undefined,
}))

/*
 * The cards expose the props the gallery hands them, and a focus target that
 * is wired up the way the real cards wire their Link.
 */
function mockCard(prefix: string, prop: string) {
  const {useAtmosphereFeedback} = jest.requireActual<
    typeof import('#/screens/Atmosphere/feedback')
  >('#/screens/Atmosphere/feedback')
  const {Pressable} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return ({
    focusProps,
    ...rest
  }: Record<string, unknown> & {
    focusProps?: ItemFocusProps
  }) => {
    const item = rest[prop] as {uri: string; title: string}
    const sendFeedback = useAtmosphereFeedback()
    return (
      <Pressable
        testID={`${prefix}-${item.uri.split('/').at(-1)}`}
        accessibilityRole="link"
        accessibilityLabel={item.title}
        accessibilityHint=""
        ref={focusProps?.focusRef}
        tabIndex={focusProps?.tabIndex}
        onFocus={focusProps?.onFocus}
        onPress={() => sendFeedback?.('app.bsky.feed.defs#requestMore')}
        onLongPress={() => sendFeedback?.('app.bsky.feed.defs#requestLess')}
      />
    )
  }
}
jest.mock('../PhotoCard', () => ({PhotoCard: mockCard('photo', 'photo')}))

const photos: app.bsky.embed.external.ViewGallery[] = [
  {
    uri: 'https://example.com/p1',
    title: 'First photo',
    description: '',
    items: [],
  },
  {
    uri: 'https://example.com/p2',
    title: 'Second photo',
    description: '',
    items: [],
  },
]

function slides() {
  return screen.UNSAFE_root.findAll(
    node =>
      typeof node.type === 'string' &&
      node.props['aria-roledescription'] === 'slide',
  )
}

it('scopes photo feedback per card without inheriting an unrelated scope', () => {
  const send = jest.fn()
  const unrelated = jest.fn()
  const feedback: AtmosphereFeedbackForContent = content =>
    content.view.uri === photos[0].uri ? send : undefined
  render(
    <AtmosphereFeedbackProvider value={unrelated}>
      <PhotoGallery photos={photos} feedback={feedback} label="Photos" />
    </AtmosphereFeedbackProvider>,
  )
  fireEvent.press(screen.getByTestId('photo-p1'))
  fireEvent(screen.getByTestId('photo-p1'), 'longPress')
  fireEvent.press(screen.getByTestId('photo-p2'))
  expect(send.mock.calls).toEqual([
    ['app.bsky.feed.defs#requestMore'],
    ['app.bsky.feed.defs#requestLess'],
  ])
  expect(unrelated).not.toHaveBeenCalled()
})

describe('PhotoGallery', () => {
  it('renders one slide per photo in a labelled gallery', () => {
    render(<PhotoGallery photos={photos} label="Photos" />)

    expect(screen.getByTestId('atmospherePhotosGallery')).toBeTruthy()
    expect(slides().map(slide => slide.props['aria-label'])).toEqual([
      'First photo',
      'Second photo',
    ])
  })

  it('wires the gallery focus target to each card', () => {
    render(<PhotoGallery photos={photos} label="Photos" />)

    expect(screen.getByTestId('photo-p1').props.tabIndex).toBe(0)
    expect(screen.getByTestId('photo-p2').props.tabIndex).toBe(-1)
  })
})
