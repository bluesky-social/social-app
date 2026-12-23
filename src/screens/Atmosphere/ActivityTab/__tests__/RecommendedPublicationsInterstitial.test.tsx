import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {publication} from '#/screens/Atmosphere/ActivityTab/__tests__/fixtures'
import {RecommendedPublicationsInterstitial} from '#/screens/Atmosphere/ActivityTab/components/RecommendedPublicationsInterstitial'
import {useRecommendedPublicationsQuery} from '#/screens/Atmosphere/ActivityTab/data/useRecommendedPublicationsQuery'
import {useFeedFeedbackCore} from '#/features/feedFeedback'

const mockSendInteraction = jest.fn()
const mockLogPress = jest.fn()

jest.mock(
  '#/screens/Atmosphere/ActivityTab/data/useRecommendedPublicationsQuery',
  () => ({
    useRecommendedPublicationsQuery: jest.fn(),
  }),
)
jest.mock('#/features/feedFeedback', () => ({useFeedFeedbackCore: jest.fn()}))
jest.mock('#/state/session', () => ({useSession: () => ({hasSession: true})}))
jest.mock('#/components/atmosphere/metrics/context', () => ({
  AtmosphereContentItem: ({children}: {children: React.ReactNode}) => children,
  useLogContentPress: () => mockLogPress,
  useAtmosphereIsActive: () => true,
  useAtmosphereMetricContext: () => undefined,
  useLogCarouselImpressions: () => {},
}))
jest.mock('#/analytics', () => ({useAnalytics: () => ({metric: jest.fn()})}))
jest.mock('#/alf', () => ({
  atoms: {},
  useTheme: () => ({atoms: {}}),
}))
jest.mock('#/screens/Atmosphere/ActivityTab/components/Interstitial', () => ({
  InterstitialFrame: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('#/components/icons/Newspaper', () => ({
  Newspaper_Stroke2_Corner2_Rounded: () => null,
}))
jest.mock('#/components/Skeleton', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Block: View, Col: View, Text: View, Row: View, Circle: View}
})
jest.mock('#/components/Gallery', () => ({
  Root: ({children}: {children: React.ReactNode}) => children,
  Item: ({children}: {children: (focusProps: object) => React.ReactNode}) =>
    children({}),
  useItemCursorStyle: () => undefined,
}))
jest.mock('#/components/atmosphere/standardSite/PublicationCard', () => {
  const {Pressable} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {useAtmosphereFeedback} = jest.requireActual<
    typeof import('#/components/atmosphere/feedFeedback')
  >('#/components/atmosphere/feedFeedback')
  return {
    PublicationCard: ({onPressCallback}: {onPressCallback: () => void}) => {
      const feedback = useAtmosphereFeedback()
      return (
        <>
          <Pressable
            testID="openPublication"
            accessibilityRole="link"
            accessibilityLabel="Open publication"
            accessibilityHint=""
            onPress={onPressCallback}
          />
          <Pressable
            testID="lessLikeThis"
            accessibilityRole="button"
            accessibilityLabel="Show less like this"
            accessibilityHint=""
            onPress={() => feedback?.('app.bsky.feed.defs#requestLess')}
          />
        </>
      )
    },
  }
})

const destination = {
  feedUri:
    'at://did:web:recommendations.test/app.bsky.feed.generator/publications',
  feedDid: 'did:web:publication-feedback.test',
}
const recordUri = 'at://did:web:author.test/site.standard.publication/1'
const item = {
  reqId: '18446744073709551615',
  feedContext: 'publication:opaque:context',
  moderation: {blur: false},
  content: {
    type: 'publication',
    view: {
      ...publication(),
      associatedRefs: [{uri: recordUri, cid: 'invalid-cid'}],
    },
  },
}

i18n.loadAndActivate({locale: 'en', messages: {}})

function renderInterstitial() {
  return render(
    <I18nProvider i18n={i18n}>
      <RecommendedPublicationsInterstitial />
    </I18nProvider>,
  )
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useFeedFeedbackCore).mockReturnValue({
    enabled: true,
    sendInteraction: mockSendInteraction,
    sendVideoWatch: jest.fn(),
  })
  jest.mocked(useRecommendedPublicationsQuery).mockReturnValue({
    data: {items: [item], recIdStr: item.reqId, ...destination},
    isPending: false,
  } as ReturnType<typeof useRecommendedPublicationsQuery>)
})

it('sends carousel clicks and card actions to the returned feedback destination with publication context', () => {
  renderInterstitial()
  expect(mockSendInteraction).not.toHaveBeenCalled()
  expect(useFeedFeedbackCore).toHaveBeenCalledWith(
    expect.objectContaining(destination),
  )

  fireEvent.press(screen.getByTestId('openPublication'))
  fireEvent.press(screen.getByTestId('lessLikeThis'))
  expect(mockLogPress).toHaveBeenCalledTimes(1)
  expect(
    mockSendInteraction.mock.calls.map(([interaction]) => interaction),
  ).toEqual(
    [
      'app.bsky.feed.defs#clickthroughItem',
      'app.bsky.feed.defs#requestLess',
    ].map(event => ({
      item: recordUri,
      event,
      reqId: item.reqId,
      feedContext: item.feedContext,
    })),
  )
})

it('keeps the skeleton while pending and hides an empty or failed result', () => {
  jest
    .mocked(useRecommendedPublicationsQuery)
    .mockReturnValue({data: undefined, isPending: true} as ReturnType<
      typeof useRecommendedPublicationsQuery
    >)
  const {rerender} = renderInterstitial()
  expect(
    screen.getByTestId('activityFeedRecommendedPublicationsSkeleton'),
  ).toBeTruthy()

  jest
    .mocked(useRecommendedPublicationsQuery)
    .mockReturnValue({data: undefined, isPending: false} as ReturnType<
      typeof useRecommendedPublicationsQuery
    >)
  rerender(
    <I18nProvider i18n={i18n}>
      <RecommendedPublicationsInterstitial />
    </I18nProvider>,
  )
  expect(
    screen.queryByTestId('activityFeedRecommendedPublicationsSkeleton'),
  ).toBeNull()
  expect(screen.queryByTestId('openPublication')).toBeNull()
})
