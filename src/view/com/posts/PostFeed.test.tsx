import type * as ReactNative from 'react-native'
import {Text, View} from 'react-native'
import {render} from '@testing-library/react-native'

import {getFeedFooterOffset, PostFeed} from '#/view/com/posts/PostFeed'

let mockBottomBarOffset = 75
let mockPostFeedQueryState = {
  data: {
    pages: [
      {
        slices: [
          {
            _reactKey: 'slice-1',
            feedPostUri: 'at://did:plc:alice/app.bsky.feed.post/1',
            isIncompleteThread: false,
            items: [
              {
                _reactKey: 'item-1',
                post: {
                  uri: 'at://did:plc:alice/app.bsky.feed.post/1',
                  author: {did: 'did:plc:alice'},
                },
                record: {},
                moderation: {},
              },
            ],
          },
        ],
      },
    ],
  },
  isFetched: true,
  isFetching: false,
  isFetchingNextPage: false,
  isRefreshing: false,
  isError: false,
  error: null,
  refetch: jest.fn(),
  hasNextPage: false,
  fetchNextPage: jest.fn(),
  isPageFillLimited: false,
}

let capturedListProps: {
  ListFooterComponent?: React.ComponentType
} = {}

jest.mock('@lingui/react', () => ({
  useLingui: () => ({
    _: (msg: unknown) => msg,
    i18n: {_: (msg: unknown) => msg},
  }),
}))
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({}),
}))
jest.mock('#/lib/hooks/useBottomBarOffset', () => ({
  useBottomBarOffset: () => mockBottomBarOffset,
}))
jest.mock('#/lib/hooks/useInitialNumToRender', () => ({
  useInitialNumToRender: () => 10,
}))
jest.mock('#/lib/hooks/useNonReactiveCallback', () => ({
  useNonReactiveCallback: <T extends (...args: unknown[]) => unknown>(fn: T) =>
    fn,
}))
jest.mock('#/state/cache/profile-shadow', () => ({
  usePostAuthorShadowFilter: () => [],
}))
jest.mock('#/state/events', () => ({
  listenPostCreated: () => () => {},
}))
jest.mock('#/state/preferences/trending', () => ({
  useTrendingSettings: () => ({trendingDisabled: true}),
}))
jest.mock('#/state/queries/post-feed', () => ({
  pollLatest: jest.fn(),
  RQKEY: () => ['post-feed'],
  usePostFeedQuery: () => mockPostFeedQueryState,
}))
jest.mock('#/state/queries/util', () => ({
  truncateAndInvalidate: jest.fn(),
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({currentAccount: undefined, hasSession: true}),
}))
jest.mock('#/state/shell/progress-guide', () => ({
  useProgressGuide: () => undefined,
}))
jest.mock('#/state/shell/selected-feed', () => ({
  useSelectedFeed: () => ({selectedFeed: 'following'}),
}))
jest.mock('#/view/com/util/List', () => ({
  List: (props: {ListFooterComponent?: React.ComponentType}) => {
    capturedListProps = props
    const Footer = props.ListFooterComponent
    return Footer ? <Footer /> : null
  },
}))
jest.mock('#/view/com/util/LoadMoreRetryBtn', () => ({
  LoadMoreRetryBtn: () => null,
}))
jest.mock('#/alf', () => ({
  atoms: {},
  useLayoutBreakpoints: () => ({rightNavVisible: false}),
  useTheme: () => ({atoms: {text_contrast_high: {}}}),
}))
jest.mock(
  '#/components/ageAssurance/AgeAssuranceDismissibleFeedBanner',
  () => ({
    AgeAssuranceDismissibleFeedBanner: () => null,
    useInternalState: () => ({visible: false}),
  }),
)
jest.mock('#/components/FeedInterstitials', () => ({
  ProgressGuide: () => null,
  SuggestedFollows: () => null,
}))
jest.mock('#/components/feeds/PostFeedVideoGridRow', () => ({
  PostFeedVideoGridRow: () => null,
  PostFeedVideoGridRowPlaceholder: () => null,
  useVideoGridColumns: () => 2,
}))
jest.mock('#/components/feeds/RepliesFeedLimited', () => ({
  RepliesFeedLimited: () => {
    const {Text: RNText} =
      jest.requireActual<typeof ReactNative>('react-native')
    return <RNText testID="replies-limited">Limited</RNText>
  },
}))
jest.mock('#/components/interstitials/FeedTrendingTopics', () => ({
  FeedTrendingTopicsInterstitial: () => null,
}))
jest.mock('#/components/interstitials/TrendingVideos', () => ({
  TrendingVideos: () => null,
}))
jest.mock('#/components/Post/Embed/StandardSiteEmbed/utils', () => ({
  isStandardSiteEmbed: () => false,
}))
jest.mock('#/components/PostFeedSkeleton', () => ({
  PostFeedSkeleton: () => null,
}))
jest.mock('#/components/RichText', () => ({
  RichText: () => null,
}))
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({
    metric: jest.fn(),
    features: {
      enabled: () => false,
      getValue: (_flag: unknown, fallback: unknown) => fallback,
      TrendingDiscoverValues: 'trending_discover_values',
      PostGalleryEmbedEnable: 'post_gallery_embed_enable',
    },
  }),
}))
jest.mock('#/features/feedFeedback', () => ({
  useFeedFeedbackContext: () => ({
    enabled: false,
    feedDescriptor: '',
    onItemSeen: jest.fn(),
  }),
}))
jest.mock(
  '#/features/liveEvents/components/DiscoverFeedLiveEventFeedsAndTrendingBanner',
  () => ({
    DiscoverFeedLiveEventFeedsAndTrendingBanner: () => null,
  }),
)
jest.mock('#/features/liveNow', () => ({
  isStatusStillActive: () => false,
  isStatusValidForViewers: () => false,
  useLiveNowConfig: () => undefined,
}))
jest.mock('#/view/com/feeds/ComposerPrompt', () => ({
  ComposerPrompt: () => null,
}))
jest.mock('#/view/com/posts/DiscoverFallbackHeader', () => ({
  DiscoverFallbackHeader: () => null,
}))
jest.mock('#/view/com/posts/FeedShutdownMsg', () => ({
  FeedShutdownMsg: () => null,
}))
jest.mock('#/view/com/posts/PostFeedErrorMessage', () => ({
  PostFeedErrorMessage: () => null,
}))
jest.mock('#/view/com/posts/PostFeedItem', () => ({
  PostFeedItem: () => null,
}))
jest.mock('#/view/com/posts/ShowLessFollowup', () => ({
  ShowLessFollowup: () => null,
}))
jest.mock('#/view/com/posts/ViewFullThread', () => ({
  ViewFullThread: () => null,
}))

beforeEach(() => {
  mockBottomBarOffset = 75
  capturedListProps = {}
  mockPostFeedQueryState = {
    ...mockPostFeedQueryState,
    isFetching: false,
    isFetchingNextPage: false,
    isError: false,
    hasNextPage: false,
    isPageFillLimited: false,
  }
})

describe('getFeedFooterOffset', () => {
  it('clears the native bottom bar when headerOffset is zero or small', () => {
    expect(
      getFeedFooterOffset({
        headerOffset: 0,
        bottomBarOffset: 75,
        isWeb: false,
      }),
    ).toBe(139)
    expect(
      getFeedFooterOffset({
        headerOffset: 24,
        bottomBarOffset: 75,
        isWeb: false,
      }),
    ).toBe(139)
  })

  it('adds bottomBarOffset alongside doubled headerOffset on native feeds with headers', () => {
    expect(
      getFeedFooterOffset({
        headerOffset: 150,
        bottomBarOffset: 75,
        isWeb: false,
      }),
    ).toBe(375)
  })

  it('does not add extra bottom bar padding on native tablets where bottomBarOffset is 0', () => {
    expect(
      getFeedFooterOffset({
        headerOffset: 0,
        bottomBarOffset: 0,
        isWeb: false,
      }),
    ).toBe(64)
  })

  it('preserves mobile web and desktop web footer offsets', () => {
    expect(
      getFeedFooterOffset({
        headerOffset: 0,
        bottomBarOffset: 75,
        isWeb: true,
      }),
    ).toBe(107)
    expect(
      getFeedFooterOffset({
        headerOffset: 0,
        bottomBarOffset: 0,
        isWeb: true,
      }),
    ).toBe(32)
    expect(
      getFeedFooterOffset({
        headerOffset: 100,
        bottomBarOffset: 0,
        isWeb: true,
      }),
    ).toBe(100)
  })
})

type FooterJsonNode = {
  props?: {
    style?: {
      height?: number
      minHeight?: number
      paddingBottom?: number
    }
  }
  children?: FooterJsonNode[]
}

function renderFeedFooterJson(
  props?: Partial<React.ComponentProps<typeof PostFeed>>,
): FooterJsonNode {
  render(
    <PostFeed
      feed="feedgen|at://did:plc:alice/app.bsky.feed.generator/test"
      renderEmptyState={() => <View />}
      {...props}
    />,
  )
  const Footer = capturedListProps.ListFooterComponent
  if (!Footer) {
    throw new Error('Expected ListFooterComponent to be provided')
  }
  return render(<Footer />).toJSON() as unknown as FooterJsonNode
}

describe('PostFeed FeedFooter', () => {
  it('renders a native spacer tall enough to clear the bottom bar when headerOffset is 0', () => {
    const root = renderFeedFooterJson()
    expect(root.props?.style).toEqual({height: 139})
  })

  it('applies bottomBarOffset paddingBottom and minHeight around end-of-feed content on native', () => {
    const root = renderFeedFooterJson({
      renderEndOfFeed: () => <Text testID="end-of-feed">End of feed</Text>,
    })

    expect(root.props?.style).toEqual({
      minHeight: 139,
      paddingBottom: 75,
    })
  })

  it('applies bottomBarOffset paddingBottom and minHeight around page-fill-limit content on native', () => {
    mockPostFeedQueryState = {
      ...mockPostFeedQueryState,
      isPageFillLimited: true,
    }
    const root = renderFeedFooterJson({
      feed: 'author|did:plc:alice|posts_with_replies',
    })

    expect(root.props?.style).toEqual({
      minHeight: 139,
      paddingBottom: 75,
    })
  })

  it('clears the bottom bar in the loading footer while fetching the next page', () => {
    mockPostFeedQueryState = {
      ...mockPostFeedQueryState,
      isFetchingNextPage: true,
    }
    const root = renderFeedFooterJson()
    expect(root.children?.[1]?.props?.style).toEqual({height: 139})
  })

  it('does not add bottom bar spacing on native tablets when bottomBarOffset is 0', () => {
    mockBottomBarOffset = 0
    const root = renderFeedFooterJson({
      renderEndOfFeed: () => <Text testID="end-of-feed">End of feed</Text>,
    })

    expect(root.props?.style).toEqual({
      minHeight: 64,
      paddingBottom: 0,
    })
  })
})
