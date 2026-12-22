import {fireEvent, render, screen} from '@testing-library/react-native'

import {AtmospherePostEmbed} from '#/components/atmosphere/AtmospherePostEmbed'

const mockMetric = jest.fn()
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric}),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  web: () => undefined,
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))
jest.mock('#/components/moderation/ContentHider', () => ({
  ContentHider: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('#/view/com/util/EventStopper', () => ({
  EventStopper: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('#/components/atmosphere/PhotoCard', () => ({PhotoCard: () => null}))
jest.mock('#/components/atmosphere/standardSite/PublicationCard', () => ({
  PublicationCard: () => null,
}))
// Stands in for the card's open link and its recommend button.
jest.mock('#/components/atmosphere/standardSite/Document', () => ({
  Document: ({onPressCallback}: {onPressCallback: () => void}) => {
    const {Pressable} =
      jest.requireActual<typeof import('react-native')>('react-native')
    const {useLogContentAction} = jest.requireActual<
      typeof import('#/components/atmosphere/metrics/context')
    >('#/components/atmosphere/metrics/context')
    const logAction = useLogContentAction()
    return (
      <>
        <Pressable
          testID="open"
          accessibilityRole="link"
          onPress={onPressCallback}
        />
        <Pressable
          testID="recommend"
          accessibilityRole="button"
          onPress={() =>
            logAction({kind: 'recommend', action: 'add', source: 'card'})
          }
        />
      </>
    )
  },
}))

const AUTHOR = 'did:plc:6ayddqghxhciedbaofoxkcbs'
const ARTICLE_URI = `at://${AUTHOR}/site.standard.document/3kdoc`
const POST_URI = 'at://did:plc:poster/app.bsky.feed.post/3kpost'
const content = {
  type: 'article',
  view: {uri: 'https://example.com', associatedRefs: [{uri: ARTICLE_URI}]},
} as never
const external = {uri: 'https://example.com'} as never

beforeEach(() => mockMetric.mockClear())

it('attributes presses and actions to the post it is embedded in', () => {
  const onOpen = jest.fn()
  render(
    <AtmospherePostEmbed
      content={content}
      external={external}
      onOpen={onOpen}
      post={{uri: POST_URI} as never}
      feedDescriptor="following"
    />,
  )
  fireEvent.press(screen.getByTestId('open'))
  fireEvent.press(screen.getByTestId('recommend'))

  const card = {
    surface: 'postEmbed',
    uri: ARTICLE_URI,
    collection: 'site.standard.document',
    authorDid: AUTHOR,
    position: 0,
    postUri: POST_URI,
    feedDescriptor: 'following',
  }
  expect(onOpen).toHaveBeenCalledTimes(1)
  expect(mockMetric.mock.calls).toEqual([
    ['atmosphere:content:press', card],
    [
      'atmosphere:content:action',
      {...card, kind: 'recommend', action: 'add', source: 'card'},
    ],
  ])
})

it('logs nothing without a post, e.g. in the composer', () => {
  render(<AtmospherePostEmbed content={content} external={external} />)
  fireEvent.press(screen.getByTestId('open'))
  fireEvent.press(screen.getByTestId('recommend'))

  expect(mockMetric).not.toHaveBeenCalled()
})
