import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {
  article,
  gallery,
} from '#/screens/Atmosphere/activity/__tests__/fixtures'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {GalleryViewerScope} from '#/components/atmosphere/GalleryViewer/scope'
import {DiscoverTab} from '../index'
import {mixDiscoverFeed, type RecommendedItem} from '../mix'
import {useDiscoverFeedQuery} from '../useDiscoverFeedQuery'

jest.mock('../useDiscoverFeedQuery', () => ({useDiscoverFeedQuery: jest.fn()}))
jest.mock('../useRecommendationFeedback', () => ({
  useRecommendationFeedback: () => ({
    forItem: () => undefined,
    onItemSeen: () => {},
  }),
}))
jest.mock('../RecommendedEyebrow', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {RecommendedEyebrow: () => <View testID="recommendedEyebrow" />}
})
jest.mock('../interstitials/FeaturedAppsInterstitial', () => ({
  FeaturedAppsInterstitial: () => null,
}))
jest.mock('../interstitials/RecommendedPublicationsInterstitial', () => ({
  RecommendedPublicationsInterstitial: () => null,
}))
jest.mock('#/screens/Atmosphere/metrics/context', () => ({
  AtmosphereContentItem: ({children}: {children: React.ReactNode}) => children,
  useLogContentImpression: () => () => {},
  useLogInterstitialSeen: () => () => {},
}))
jest.mock('#/screens/Atmosphere/metrics/useLoadMetrics', () => ({
  useLoadMetrics: () => ({logRefresh: () => {}}),
}))
jest.mock('#/components/atmosphere/GalleryViewer/scope', () => ({
  GalleryViewerScope: jest.fn(
    ({children}: {children: React.ReactNode}) => children,
  ),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({atoms: new Proxy({}, {get: () => ({})})}),
}))
jest.mock('#/components/Typography', () => ({
  Text: jest.requireActual<typeof import('react-native')>('react-native').Text,
}))
jest.mock('#/components/Loader', () => ({Loader: () => null}))
jest.mock('#/components/Lists', () => ({ListFooter: () => null}))
jest.mock('#/view/com/util/error/ErrorMessage', () => {
  const {Pressable, Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    ErrorMessage: ({
      message,
      onPressTryAgain,
    }: {
      message: string
      onPressTryAgain: () => void
    }) => (
      <Pressable
        testID="errorRetry"
        accessibilityRole="button"
        onPress={onPressTryAgain}>
        <Text>{message}</Text>
      </Pressable>
    ),
  }
})
jest.mock('#/view/com/util/List', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    List: ({
      testID,
      data,
      renderItem,
      ListEmptyComponent,
    }: {
      testID: string
      data: unknown[]
      renderItem: (info: {item: unknown; index: number}) => React.ReactNode
      ListEmptyComponent: React.ReactNode
    }) => (
      <View testID={testID}>
        {data.length
          ? data.map((item, index) => (
              <View key={index}>{renderItem({item, index})}</View>
            ))
          : ListEmptyComponent}
      </View>
    ),
  }
})
jest.mock(
  '#/screens/Atmosphere/activity/components/ActivityContentHider',
  () => ({ActivityContentHider: () => null}),
)
jest.mock('#/screens/Atmosphere/activity/components/ActivityRow', () => ({
  ActivityContentCard: () => null,
}))

const recommended = (
  content: AtmosphereContent,
  blur = false,
): RecommendedItem =>
  ({
    reqId: 'req',
    content,
    moderation: {blur, filter: false},
  }) as unknown as RecommendedItem

function mockQuery(value: Partial<ReturnType<typeof useDiscoverFeedQuery>>) {
  jest
    .mocked(useDiscoverFeedQuery)
    .mockReturnValue(value as ReturnType<typeof useDiscoverFeedQuery>)
}

function dataFor(items: RecommendedItem[]) {
  return {
    rows: mixDiscoverFeed({recommendations: items}),
    recommendations: {
      items,
      recIdStr: 'req',
      feedUri: 'at://did:web:rec.test/app.bsky.feed.generator/x' as const,
      feedDid: 'did:web:feedback.test' as const,
    },
  }
}

function renderTab() {
  return render(
    <I18nProvider i18n={i18n}>
      <DiscoverTab />
    </I18nProvider>,
  )
}

beforeEach(() => {
  i18n.loadAndActivate({locale: 'en', messages: {}})
  jest.mocked(GalleryViewerScope).mockClear()
})

it('shows an error with retry when recommendations fail to load', () => {
  const refetch = jest.fn().mockResolvedValue(undefined)
  mockQuery({data: undefined, isError: true, error: new Error('x'), refetch})
  renderTab()
  expect(
    screen.getByText('Could not load recommendations. Please try again.'),
  ).toBeTruthy()
  expect(screen.queryByTestId('discoverFeedList')).toBeNull()
  fireEvent.press(screen.getByTestId('errorRetry'))
  expect(refetch).toHaveBeenCalledTimes(1)
})

it('shows a loader while loading', () => {
  mockQuery({data: undefined, isError: false, refetch: jest.fn()})
  renderTab()
  expect(screen.getByTestId('discoverFeedLoading')).toBeTruthy()
})

it('shows the empty state without recommendations', () => {
  mockQuery({data: dataFor([]), isError: false, refetch: jest.fn()})
  renderTab()
  expect(screen.getByTestId('discoverFeedEmpty')).toBeTruthy()
})

it('labels a run of recommendations once and scopes the viewer to unblurred galleries', () => {
  const visible = gallery()
  const blurred = {
    ...gallery(),
    uri: 'https://grain.social/manton/gallery/2',
  } as const
  mockQuery({
    data: dataFor([
      recommended({type: 'article', view: article()}),
      recommended({type: 'gallery', view: blurred}, true),
      recommended({type: 'gallery', view: visible}),
    ]),
    isError: false,
    refetch: jest.fn(),
  })
  renderTab()
  expect(screen.getAllByTestId('discoverFeedRecommendedRow')).toHaveLength(3)
  expect(screen.getAllByTestId('recommendedEyebrow')).toHaveLength(1)
  const scopeProps = jest.mocked(GalleryViewerScope).mock.lastCall?.[0]
  expect(scopeProps?.galleries).toEqual([visible])
})
