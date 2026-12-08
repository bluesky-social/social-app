import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {render, screen} from '@testing-library/react-native'

import {
  actorGroup,
  article,
  debbie,
  gallery,
  item,
  label,
  manton,
  moderationOpts,
  NSID,
  page,
} from '#/screens/Atmosphere/activity/__tests__/fixtures'
import {
  type ActivityRow,
  toActivityRows,
} from '#/screens/Atmosphere/activity/rows'
import {GalleryViewerScope} from '#/components/atmosphere/GalleryViewer/scope'
import {type app} from '#/lexicons'
import {FollowingTab} from '../index'
import {LiveNowRow} from '../LiveNowRow'
import {type Livestream} from '../useFollowingFeedQuery'

type QueryResult = {
  data?: {pages: ActivityRow[][]; livestreams: Livestream[]}
  error?: unknown
  isError?: boolean
  hasNextPage?: boolean
  isFetchingNextPage?: boolean
}

let mockQuery: QueryResult = {}

jest.mock('../useFollowingFeedQuery', () => ({
  useFollowingFeedQuery: () => ({
    refetch: jest.fn(),
    fetchNextPage: jest.fn(),
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    ...mockQuery,
  }),
}))
jest.mock('../LiveNowRow', () => ({LiveNowRow: jest.fn(() => null)}))
jest.mock('#/components/atmosphere/GalleryViewer/scope', () => ({
  GalleryViewerScope: jest.fn(
    ({children}: {children: React.ReactNode}) => children,
  ),
}))
jest.mock('#/screens/Atmosphere/activity/components/ActivityRow', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    ActivityRow: ({row}: {row: ActivityRow}) => (
      <Text testID="activityRow">{row.key}</Text>
    ),
  }
})
jest.mock('#/screens/Atmosphere/metrics/context', () => ({
  useLogContentImpression: () => jest.fn(),
}))
jest.mock('#/screens/Atmosphere/metrics/useLoadMetrics', () => ({
  useLoadMetrics: () => ({logRefresh: jest.fn()}),
}))
jest.mock('#/view/com/util/List', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    List: ({
      testID,
      data,
      renderItem,
      ListHeaderComponent,
      ListEmptyComponent,
      ListFooterComponent,
    }: {
      testID: string
      data: unknown[]
      renderItem: (info: {item: unknown; index: number}) => React.ReactNode
      ListHeaderComponent: React.ReactNode
      ListEmptyComponent: React.ReactNode
      ListFooterComponent: React.ReactNode
    }) => (
      <View testID={testID}>
        {ListHeaderComponent}
        {data.length
          ? data.map((item, index) => (
              <View key={index}>{renderItem({item, index})}</View>
            ))
          : ListEmptyComponent}
        {ListFooterComponent}
      </View>
    ),
  }
})
jest.mock('#/view/com/util/error/ErrorMessage', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    ErrorMessage: ({message}: {message: string}) => <Text>{message}</Text>,
  }
})
jest.mock('#/components/Loader', () => ({Loader: () => null}))
jest.mock('#/components/Lists', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    ListFooter: ({
      hasNextPage,
      showEndMessage,
      renderEndMessage,
    }: {
      hasNextPage?: boolean
      showEndMessage?: boolean
      renderEndMessage?: () => React.ReactNode
    }) => (
      <View testID="listFooter">
        {!hasNextPage && showEndMessage && renderEndMessage?.()}
      </View>
    ),
  }
})
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({atoms: new Proxy({}, {get: () => ({})})}),
}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})

function galleryView(
  n: number,
  labelVals: string[] = [],
): ReturnType<typeof gallery> {
  const uri = `https://grain.social/manton/gallery/${n}` as const
  return {
    ...gallery(),
    uri,
    labels: labelVals.map(val => label(val, uri)),
  }
}

function rowsOf(...feed: Parameters<typeof page>[0]) {
  return toActivityRows(page(feed), 0, moderationOpts)
}

function setup(query: QueryResult) {
  mockQuery = query
  const i18n = setupI18n({locale: 'en', messages: {en: {}}})
  render(
    <I18nProvider i18n={i18n}>
      <FollowingTab />
    </I18nProvider>,
  )
}

function galleriesInScope() {
  const calls = jest.mocked(GalleryViewerScope).mock.calls
  return calls
    .at(-1)?.[0]
    .galleries.map((view: app.bsky.embed.external.ViewGallery) => view.uri)
}

const documentRows = rowsOf(
  item({actor: debbie, collection: NSID.document, view: article()}),
)

beforeEach(() => {
  jest.clearAllMocks()
  mockQuery = {}
})

it('shows a loader before data arrives', () => {
  setup({})
  expect(screen.getByTestId('followingFeedLoading')).toBeTruthy()
})

it('shows an error if the first load fails', () => {
  setup({isError: true, error: new Error('offline')})
  expect(
    screen.getByText('Could not load activity. Please try again.'),
  ).toBeTruthy()
  expect(screen.queryByTestId('followingFeedList')).toBeNull()
})

it('shows the empty state and no Live now streams for an empty timeline', () => {
  setup({data: {pages: [[]], livestreams: []}})

  expect(screen.getByTestId('followingFeedList')).toBeTruthy()
  expect(screen.getByTestId('followingFeedEmpty')).toBeTruthy()
  expect(screen.getByText('Nothing here yet. Check back soon.')).toBeTruthy()
  expect(jest.mocked(LiveNowRow)).toHaveBeenLastCalledWith(
    {livestreams: []},
    undefined,
  )
  expect(screen.queryByText('You’re all caught up')).toBeNull()
  expect(galleriesInScope()).toEqual([])
})

it('says the viewer is all caught up once the timeline ends', () => {
  setup({data: {pages: [documentRows], livestreams: []}, hasNextPage: false})

  expect(screen.getAllByTestId('activityRow')).toHaveLength(1)
  expect(screen.queryByTestId('followingFeedEmpty')).toBeNull()
  expect(screen.getByText('You’re all caught up')).toBeTruthy()
})

it('is not caught up while more of the timeline can load', () => {
  setup({data: {pages: [documentRows], livestreams: []}, hasNextPage: true})

  expect(screen.queryByText('You’re all caught up')).toBeNull()
})

it('hands the viewer the unblurred galleries in feed order', () => {
  const rows = rowsOf(
    item({
      actor: manton,
      collection: NSID.gallery,
      view: galleryView(1),
      rkey: 'a',
    }),
    item({actor: debbie, collection: NSID.document, view: article()}),
    item({
      actor: manton,
      collection: NSID.gallery,
      view: galleryView(2, ['!warn']),
      rkey: 'b',
    }),
    actorGroup({
      actor: manton,
      collection: NSID.gallery,
      view: galleryView(3),
      moreViews: [
        galleryView(4, ['!warn']),
        galleryView(5),
        // Not shown in the group's list, which stops after two items.
        galleryView(6),
      ],
      count: 4,
    }),
  )
  setup({data: {pages: [rows], livestreams: []}})

  expect(galleriesInScope()).toEqual([
    'https://grain.social/manton/gallery/1',
    'https://grain.social/manton/gallery/3',
    'https://grain.social/manton/gallery/5',
  ])
})
