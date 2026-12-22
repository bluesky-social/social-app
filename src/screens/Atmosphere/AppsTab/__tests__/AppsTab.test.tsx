import {type RefreshControlProps} from 'react-native'
import {createDeferrable} from '@atproto/common-web'
import {act, fireEvent, render, screen} from '@testing-library/react-native'

import {AtmosphereAppsTab} from '#/screens/Atmosphere/AppsTab'
import {
  type AtmosphereApp,
  useAtmosphereAppsQuery,
} from '#/screens/Atmosphere/AppsTab/useAtmosphereAppsQuery'
import {AtmosphereMetricsScope} from '#/components/atmosphere/metrics/context'

const mockMetric = jest.fn()
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric}),
}))

jest.mock('@lingui/react', () => ({
  useLingui: () => ({
    _: (message: {message?: string} | string) =>
      typeof message === 'string' ? message : (message.message ?? ''),
  }),
}))

/* The most recent shared value, so tests can read it after effects run. */
const mockProgress: {get: () => number} = {get: () => 0}

jest.mock('#/state/shell/shell-layout', () => ({
  useShellLayout: () => ({footerHeight: {get: () => 0}}),
}))

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: {
    View: jest.requireActual<typeof import('react-native')>('react-native')
      .View,
  },
  useAnimatedStyle: (fn: () => object) => fn(),
  useSharedValue: (initial: number) => {
    const {useState} = require('react') as typeof import('react')
    return useState(() => {
      let value = initial
      const sharedValue = {
        get: () => value,
        set: (next: number) => (value = next),
      }
      mockProgress.get = sharedValue.get
      return sharedValue
    })[0]
  },
  withTiming: (value: number) => value,
}))

/* Renders every row, and exposes onItemSeen for impression tests. */
let mockOnItemSeen: ((row: unknown, index: number) => void) | undefined
let mockRows: unknown[] = []
jest.mock('#/view/com/util/List', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    List: ({
      testID,
      data,
      renderItem,
      onItemSeen,
      ListHeaderComponent,
      ListEmptyComponent,
      ...props
    }: {
      testID: string
      data: unknown[]
      renderItem: (info: {item: unknown; index: number}) => React.ReactNode
      onItemSeen: (row: unknown, index: number) => void
      ListHeaderComponent: React.ReactNode
      ListEmptyComponent: React.ReactNode
    }) => {
      mockOnItemSeen = onItemSeen
      mockRows = data
      return (
        <View testID={testID} {...props}>
          {ListHeaderComponent}
          {data.length
            ? data.map((item, index) => (
                <View key={index}>{renderItem({item, index})}</View>
              ))
            : ListEmptyComponent}
        </View>
      )
    },
  }
})

jest.mock('#/components/KnownFollowers', () => ({
  shouldShowKnownFollowers: () => false,
}))

// For you's sections pick from every app, so this lists what it receives.
jest.mock('#/screens/Atmosphere/AppsTab/AppsForYou', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    getForYouRows: (apps: {id: string}[]) => [
      {kind: 'featured', key: 'featured'},
      ...apps.map((app, position) => ({
        kind: 'app',
        key: `popular:${app.id}`,
        app,
        metric: {position, hasSocialProof: false, forYouSection: 'popular'},
      })),
    ],
    FeaturedSection: () => <View testID="appsForYou" />,
    SectionHeader: () => null,
  }
})

const mockRefetchFeatured = jest.fn()
jest.mock('#/screens/Atmosphere/AppsTab/useAtmosphereAppsQuery', () => ({
  useAtmosphereAppsQuery: jest.fn(),
  useAtmosphereFeaturedAppsQuery: () => ({refetch: mockRefetchFeatured}),
}))

jest.mock('#/components/Layout', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Content: View}
})

jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})

jest.mock('#/components/Loader', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Loader: () => <View testID="loader" />}
})

jest.mock('#/view/com/util/error/ErrorMessage', () => {
  const {Pressable, Text, View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    ErrorMessage: ({
      message,
      onPressTryAgain,
    }: {
      message: string
      onPressTryAgain: () => void
    }) => (
      <View>
        <Text>{message}</Text>
        <Pressable
          testID="retry"
          accessibilityRole="button"
          onPress={onPressTryAgain}
        />
      </View>
    ),
  }
})

jest.mock('#/components/atmosphere/apps/AppListCard', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    AppListCard: ({app}: {app: {title: string}}) => <Text>{app.title}</Text>,
  }
})

jest.mock('#/screens/Notifications/components/TabPills', () => {
  const {Pressable, Text, View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    TabPills: ({
      tabs,
      selectedTab,
      onSelectTab,
    }: {
      tabs: {key: string; label: string}[]
      selectedTab: string
      onSelectTab: (key: string) => void
    }) => (
      <View>
        <Text testID="selectedTab">{selectedTab}</Text>
        {tabs.map(tab => (
          <Pressable
            key={tab.key}
            testID={`pill-${tab.key}`}
            accessibilityRole="tab"
            onPress={() => onSelectTab(tab.key)}>
            <Text>{tab.label}</Text>
          </Pressable>
        ))}
      </View>
    ),
  }
})

const mockQuery = jest.mocked(useAtmosphereAppsQuery)
const refetch = jest.fn()

/** The loading and error states use a RefreshControl; the list takes props. */
function getRefreshControlProps(): {
  refreshing?: boolean
  onRefresh?: () => void
} {
  const props = screen.getByTestId('atmosphereAppsTab').props as {
    refreshControl?: React.ReactElement<RefreshControlProps>
    refreshing?: boolean
    onRefresh?: () => void
  }
  return (
    props.refreshControl?.props ?? {
      refreshing: props.refreshing,
      onRefresh: props.onRefresh,
    }
  )
}

function setQuery(result: Partial<ReturnType<typeof useAtmosphereAppsQuery>>) {
  mockQuery.mockReturnValue({
    data: undefined,
    isError: false,
    isPending: false,
    isRefetching: false,
    refetch,
    ...result,
  } as never)
}

const url = 'https://example.com/app'
const data: AtmosphereApp[] = [
  {id: 'blog', title: 'Blog app', url, category: 'writing'},
  {id: 'photo', title: 'Photo app', url, category: 'photography'},
  {id: 'game', title: 'Game app', url, category: 'games'},
  {id: 'social', title: 'Social app', url, category: 'social'},
  {id: 'dev', title: 'Dev app', url, category: 'dev'},
  {id: 'audio', title: 'Audio app', url, category: 'audio'},
  {id: 'event', title: 'Event app', url, category: 'events'},
  {id: 'util', title: 'Util app', url, category: 'utils'},
  {id: 'unknown', title: 'Unknown app', url, category: 'new'},
  {id: 'missing', title: 'Missing app', url},
]

const populatedKeys = [
  'all',
  'writing',
  'photography',
  'games',
  'social',
  'dev',
  'audio',
  'events',
  'utils',
]

function pillKeys() {
  return screen
    .getAllByTestId(/^pill-/)
    .map(pill => (pill.props as {testID: string}).testID.slice('pill-'.length))
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('AtmosphereAppsTab', () => {
  it('shows an accessible loader while the first request is pending', () => {
    setQuery({isPending: true})
    render(<AtmosphereAppsTab />)

    expect(screen.getByTestId('atmosphereAppsTab')).toBeTruthy()
    expect(screen.getByTestId('atmosphereAppsTabLoading')).toBeTruthy()
    expect(screen.getByLabelText('Loading Atmosphere content')).toBeTruthy()
    expect(screen.queryByTestId('selectedTab')).toBeNull()
  })

  it('offers retry when the first request fails', () => {
    setQuery({isError: true})
    render(<AtmosphereAppsTab />)

    expect(
      screen.getByText('Could not load Atmosphere content. Please try again.'),
    ).toBeTruthy()
    fireEvent.press(screen.getByTestId('retry'))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('gives For you every app, including uncategorized ones', () => {
    setQuery({data})
    render(<AtmosphereAppsTab />)

    expect(screen.getByTestId('selectedTab').props.children).toBe('all')
    expect(screen.getByTestId('appsForYou')).toBeTruthy()
    for (const title of [
      'Blog app',
      'Photo app',
      'Game app',
      'Social app',
      'Dev app',
      'Audio app',
      'Event app',
      'Util app',
      'Unknown app',
      'Missing app',
    ]) {
      expect(screen.getByText(title)).toBeTruthy()
    }
    expect(screen.queryByText('No apps in this category yet.')).toBeNull()
    expect(screen.queryByTestId('retry')).toBeNull()
  })

  it.each([
    ['writing', 'Blog app'],
    ['photography', 'Photo app'],
    ['games', 'Game app'],
    ['social', 'Social app'],
    ['dev', 'Dev app'],
    ['audio', 'Audio app'],
    ['events', 'Event app'],
    ['utils', 'Util app'],
  ])('filters %s locally without refetching', (key, title) => {
    setQuery({data})
    render(<AtmosphereAppsTab />)

    fireEvent.press(screen.getByTestId(`pill-${key}`))

    expect(screen.getByTestId('selectedTab').props.children).toBe(key)
    expect(mockProgress.get()).toBe(populatedKeys.indexOf(key))
    expect(screen.getByText(title)).toBeTruthy()
    expect(screen.queryByText('Unknown app')).toBeNull()
    expect(screen.queryByText('Missing app')).toBeNull()
    expect(screen.getAllByText(/ app$/)).toHaveLength(1)
    expect(refetch).not.toHaveBeenCalled()
  })

  it('logs category changes with their app count', () => {
    setQuery({data})
    render(
      <AtmosphereMetricsScope tab="apps" surface="tab" isActive={false}>
        <AtmosphereAppsTab />
      </AtmosphereMetricsScope>,
    )

    fireEvent.press(screen.getByTestId('pill-all'))
    fireEvent.press(screen.getByTestId('pill-writing'))
    fireEvent.press(screen.getByTestId('pill-all'))
    expect(mockMetric.mock.calls).toEqual([
      [
        'atmosphere:appsTab:categorySelected',
        {
          tab: 'apps',
          surface: 'tab',
          category: 'writing',
          previousCategory: 'all',
          resultCount: 1,
        },
      ],
      [
        'atmosphere:appsTab:categorySelected',
        {
          tab: 'apps',
          surface: 'tab',
          category: 'all',
          previousCategory: 'writing',
          resultCount: 10,
        },
      ],
    ])
  })

  it('logs app card impressions once per category, when active', () => {
    setQuery({data})
    const scope = (isActive: boolean) => (
      <AtmosphereMetricsScope tab="apps" surface="tab" isActive={isActive}>
        <AtmosphereAppsTab />
      </AtmosphereMetricsScope>
    )
    const {rerender} = render(scope(false))
    const seeRow = (index: number) =>
      act(() => mockOnItemSeen?.(mockRows[index], index))

    // The featured row and untitled apps don't log here.
    seeRow(0)
    seeRow(1)
    expect(mockMetric).not.toHaveBeenCalled()
    rerender(scope(true))
    seeRow(1)
    fireEvent.press(screen.getByTestId('pill-writing'))
    seeRow(0)
    seeRow(0)

    expect(
      mockMetric.mock.calls.filter(
        ([event]) => event === 'atmosphere:appCard:impression',
      ),
    ).toEqual([
      [
        'atmosphere:appCard:impression',
        {
          tab: 'apps',
          surface: 'tab',
          position: 0,
          hasSocialProof: false,
          forYouSection: 'popular',
        },
      ],
      [
        'atmosphere:appCard:impression',
        {
          tab: 'apps',
          surface: 'tab',
          appUrl: url,
          appCategory: 'writing',
          position: 0,
          hasSocialProof: false,
          selectedCategory: 'writing',
        },
      ],
    ])
  })

  it('shows only All and populated categories, in order', () => {
    setQuery({data})
    render(<AtmosphereAppsTab />)

    expect(pillKeys()).toEqual(populatedKeys)
    for (const label of ['Social', 'Dev', 'Audio', 'Events', 'Utils']) {
      expect(screen.getByText(label)).toBeTruthy()
    }
    // No apps in either.
    expect(screen.queryByText('Video')).toBeNull()
    expect(screen.queryByText('Feeds')).toBeNull()
  })

  it('keeps All and the empty message for an empty response', () => {
    setQuery({data: []})
    render(<AtmosphereAppsTab />)

    expect(pillKeys()).toEqual(['all'])
    expect(screen.getByText('No apps in this category yet.')).toBeTruthy()
  })

  it('returns to All when a refresh removes the selected category', () => {
    setQuery({data})
    const {rerender} = render(<AtmosphereAppsTab />)
    fireEvent.press(screen.getByTestId('pill-dev'))
    expect(screen.getByTestId('selectedTab').props.children).toBe('dev')

    setQuery({data: data.filter(app => app.category !== 'dev')})
    rerender(<AtmosphereAppsTab />)

    expect(screen.getByTestId('selectedTab').props.children).toBe('all')
    expect(mockProgress.get()).toBe(0)
    expect(screen.getByText('Blog app')).toBeTruthy()
    expect(screen.getByText('Unknown app')).toBeTruthy()
    expect(screen.queryByTestId('pill-dev')).toBeNull()
  })

  it('moves the indicator when a refresh removes a category before the selected one', () => {
    setQuery({data})
    const {rerender} = render(<AtmosphereAppsTab />)
    fireEvent.press(screen.getByTestId('pill-dev'))
    expect(mockProgress.get()).toBe(5)

    setQuery({data: data.filter(app => app.category !== 'photography')})
    rerender(<AtmosphereAppsTab />)

    expect(screen.getByTestId('selectedTab').props.children).toBe('dev')
    expect(mockProgress.get()).toBe(4)
    expect(screen.getByText('Dev app')).toBeTruthy()
    expect(refetch).not.toHaveBeenCalled()
  })

  it('keeps cached apps and offers retry when a refetch fails', () => {
    setQuery({data, isError: true})
    render(<AtmosphereAppsTab />)

    expect(screen.getByText('Blog app')).toBeTruthy()
    fireEvent.press(screen.getByTestId('retry'))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['loading', {isPending: true}],
    ['error', {isError: true}],
    ['loaded', {data}],
  ])('shows the spinner only for a pull while %s', async (_name, result) => {
    const refresh = createDeferrable()
    refetch.mockReturnValueOnce(refresh.complete)
    setQuery({...result, isRefetching: true})
    render(<AtmosphereAppsTab />)

    expect(getRefreshControlProps().refreshing).toBe(false)
    act(() => {
      void getRefreshControlProps().onRefresh?.()
    })
    expect(refetch).toHaveBeenCalledTimes(1)
    expect(mockRefetchFeatured).toHaveBeenCalledTimes(1)
    expect(getRefreshControlProps().refreshing).toBe(true)

    await act(async () => {
      refresh.resolve()
      await refresh.complete
    })
    expect(getRefreshControlProps().refreshing).toBe(false)
  })
})
