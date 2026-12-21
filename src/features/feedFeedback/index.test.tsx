import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {act, renderHook} from '@testing-library/react-native'

import {
  DISCOVER_FEED_URI,
  PROD_DEFAULT_FEED,
  STAGING_DEFAULT_FEED,
  TRENDING_DID,
} from '#/lib/constants'
import {type FeedSourceFeedInfo} from '#/state/queries/feed'
import {type FeedPostSliceItem} from '#/state/queries/post-feed'
import {getItemsForFeedback} from '#/view/com/posts/PostFeed'
import {
  canAskShowLessReason,
  FeedFeedbackProvider,
  type FeedFeedbackViewContext,
  type FeedItem,
  FeedItemProvider,
  unspeccedInteraction,
  useFeedFeedback,
  useFeedFeedbackCore,
  useFeedItemFeedback,
} from '#/features/feedFeedback'
import {app} from '#/lexicons'

const mockCall = jest.fn((..._args: unknown[]) => Promise.resolve())
const mockClientUsed = jest.fn((_client: 'firstParty' | 'thirdParty') => {})
const mockAnalytics = {
  logger: {
    useChild: () => ({debug: () => {}}),
    Context: {FeedFeedback: 'feed-feedback'},
  },
  metric: () => {},
}

jest.mock('#/state/session', () => ({
  useFirstPartyProxyClient: () => ({
    call: (...args: unknown[]) => {
      mockClientUsed('firstParty')
      return mockCall(...args)
    },
  }),
  useThirdPartyProxyClient: () => ({
    call: (...args: unknown[]) => {
      mockClientUsed('thirdParty')
      return mockCall(...args)
    },
  }),
  useIsCurrentSessionClient: () => () => true,
}))
jest.mock('#/analytics', () => ({useAnalytics: () => mockAnalytics}))
// Only used by onItemSeen, and importing it pulls in the whole feed list.
jest.mock('#/view/com/posts/PostFeed', () => ({getItemsForFeedback: jest.fn()}))
// The real module imports Reanimated, which needs its native half.
jest.mock('#/state/queries/feed', () => ({
  isFeedSourceFeedInfo: (feed: {type: string}) => feed.type === 'feed',
}))

const POST_URI = 'at://did:plc:author/app.bsky.feed.post/1'
const THIRD_PARTY_FEED_URI = 'at://did:plc:someone/app.bsky.feed.generator/cats'

const discover = feed(DISCOVER_FEED_URI, 'did:web:recs.bsky.app')
const thirdParty = {
  ...feed(THIRD_PARTY_FEED_URI, 'did:web:cats.test'),
  acceptsInteractions: true,
}

function feed(uri: string, did: string) {
  return {
    type: 'feed',
    uri,
    feedDescriptor: `feedgen|${uri}`,
    view: {did},
  } as unknown as FeedSourceFeedInfo
}

beforeEach(() => {
  jest.useFakeTimers()
  mockCall.mockClear()
  mockClientUsed.mockClear()
  jest.mocked(getItemsForFeedback).mockReturnValue([])
})
afterEach(() => {
  jest.useRealTimers()
})

function render(
  viewContext: FeedFeedbackViewContext = 'feed',
  feedInfo: FeedSourceFeedInfo = discover,
) {
  return renderHook(() => useFeedFeedback(feedInfo, true, viewContext)).result
}

/**
 * Waits out the send throttle and returns the interactions that were sent to
 * the feed, or `[]` if nothing was.
 */
function flush(
  feedInfo: FeedSourceFeedInfo = discover,
  client: 'firstParty' | 'thirdParty' = feedInfo === thirdParty
    ? 'thirdParty'
    : 'firstParty',
) {
  act(() => {
    jest.advanceTimersByTime(10e3)
  })
  if (mockCall.mock.calls.length === 0) return []
  expect(mockCall).toHaveBeenCalledTimes(1)
  const [method, input, options] = mockCall.mock.calls[0]
  expect(method).toBe(app.bsky.feed.sendInteractions)
  expect(input).toMatchObject({feed: feedInfo.uri})
  expect(options).toEqual({service: `${feedInfo.view?.did}#bsky_fg`})
  expect(mockClientUsed).toHaveBeenCalledWith(client)
  return (input as app.bsky.feed.sendInteractions.$InputBody).interactions
}

function save(type: 'save' | 'unsave') {
  return unspeccedInteraction({
    item: POST_URI,
    feedContext: 'context',
    reqId: 'req',
    payload: {type},
  })
}

describe('useFeedFeedback', () => {
  it('preserves seen attribution and deduplicates by post identity', () => {
    const item = {uri: POST_URI} as unknown as FeedPostSliceItem
    jest
      .mocked(getItemsForFeedback)
      .mockReturnValue([{item, feedContext: 'context', reqId: 'req'}])
    const result = render()
    act(() => {
      result.current.onItemSeen({})
      result.current.onItemSeen({})
    })

    expect(flush()).toEqual([
      {
        item: POST_URI,
        event: 'app.bsky.feed.defs#interactionSeen',
        feedContext: 'context',
        reqId: 'req',
        viewContext: 'feed',
      },
    ])
  })

  it.each(['feed', 'thread'] as const)(
    'sends where the interaction happened: %s',
    viewContext => {
      const result = render(viewContext)
      act(() => {
        result.current.sendInteraction({
          item: POST_URI,
          event: 'app.bsky.feed.defs#interactionLike',
          feedContext: 'context',
          reqId: 'req',
        })
      })

      expect(flush()).toEqual([
        {
          item: POST_URI,
          event: 'app.bsky.feed.defs#interactionLike',
          feedContext: 'context',
          reqId: 'req',
          viewContext,
        },
      ])
    },
  )

  it('sends unspecced events with their payload', () => {
    const result = render()
    act(() => {
      result.current.sendInteraction(
        unspeccedInteraction({
          item: POST_URI,
          feedContext: undefined,
          reqId: undefined,
          payload: {
            type: 'report',
            reason: 'tools.ozone.report.defs#reasonMisleadingSpam',
          },
        }),
      )
    })

    expect(flush()).toEqual([
      {
        item: POST_URI,
        event: 'app.bsky.feed.defs#interactionUnspecced',
        payload: {
          type: 'report',
          reason: 'tools.ozone.report.defs#reasonMisleadingSpam',
        },
        viewContext: 'feed',
      },
    ])
  })

  it('sends the latest of a toggle last, and each event once', () => {
    const result = render()
    act(() => {
      result.current.sendInteraction(save('save'))
      result.current.sendInteraction(save('unsave'))
      result.current.sendInteraction(save('save'))
    })

    expect(flush().map(interaction => interaction.payload)).toEqual([
      {type: 'unsave'},
      {type: 'save'},
    ])
  })

  it('never sends unspecced events to third-party feeds', () => {
    const result = render('feed', thirdParty)
    act(() => {
      result.current.sendInteraction(save('save'))
      result.current.sendInteraction({
        item: POST_URI,
        event: 'app.bsky.feed.defs#interactionLike',
      })
    })

    expect(flush(thirdParty).map(interaction => interaction.event)).toEqual([
      'app.bsky.feed.defs#interactionLike',
    ])
  })

  it('sends follows to third-party feeds', () => {
    const result = render('thread', thirdParty)
    act(() => {
      result.current.sendInteraction({
        item: POST_URI,
        event: 'app.bsky.feed.defs#interactionFollow',
      })
    })

    expect(flush(thirdParty).map(interaction => interaction.event)).toEqual([
      'app.bsky.feed.defs#interactionFollow',
    ])
  })
})

describe('useFeedFeedbackCore', () => {
  it('sends publication clicks and unspecced feedback to the first-party publication feed', () => {
    const publications = feed(
      PROD_DEFAULT_FEED('atmosphere-publications'),
      'did:web:discover.bsky.app',
    )
    const {result} = renderHook(() =>
      useFeedFeedbackCore({
        feedUri: publications.uri,
        feedDid: publications.view?.did,
        enabled: true,
        viewContext: 'feed',
      }),
    )
    const item = 'at://did:plc:author/site.standard.publication/1'
    const context = {
      item,
      reqId: '18446744073709551615',
      feedContext: 'publication:opaque',
    } as const
    act(() => {
      result.current.sendInteraction({
        ...context,
        event: 'app.bsky.feed.defs#clickthroughItem',
      })
      result.current.sendInteraction(
        unspeccedInteraction({...context, payload: {type: 'hide'}}),
      )
    })
    expect(flush(publications)).toEqual([
      {
        ...context,
        event: 'app.bsky.feed.defs#clickthroughItem',
        viewContext: 'feed',
      },
      {
        ...context,
        event: 'app.bsky.feed.defs#interactionUnspecced',
        payload: {type: 'hide'},
        viewContext: 'feed',
      },
    ])
  })

  const TRENDING_FEED = `at://${TRENDING_DID}/app.bsky.feed.generator/topic`
  it.each([
    ['trending', TRENDING_FEED, 'did:web:recs.bsky.app', 'firstParty'],
    [
      'staging discover',
      STAGING_DEFAULT_FEED('whats-hot'),
      'did:web:discover.bsky.app',
      'firstParty',
    ],
    [
      '3p-hosted trending',
      TRENDING_FEED,
      'did:web:api.graze.social',
      'thirdParty',
    ],
    [
      '3p-hosted bsky.app',
      PROD_DEFAULT_FEED('cats'),
      'did:web:cats.test',
      'thirdParty',
    ],
  ] as const)(
    'sends %s feedback through the %s client',
    (_name, uri, did, client) => {
      const {result} = renderHook(() =>
        useFeedFeedbackCore({
          feedUri: uri,
          feedDid: did,
          enabled: true,
          viewContext: 'feed',
        }),
      )
      act(() =>
        result.current.sendInteraction({
          item: POST_URI,
          event: 'app.bsky.feed.defs#requestMore',
        }),
      )

      expect(flush(feed(uri, did), client)).toHaveLength(1)
    },
  )

  it('sends non-post feedback without feed metadata', () => {
    const {result} = renderHook(() =>
      useFeedFeedbackCore({
        feedUri: DISCOVER_FEED_URI,
        feedDid: discover.view?.did,
        enabled: true,
        viewContext: 'feed',
      }),
    )
    const interaction: app.bsky.feed.defs.Interaction = {
      item: 'at://did:plc:author/site.standard.document/1',
      event: 'app.bsky.feed.defs#requestMore',
      reqId: '9007199254740993123',
    }
    act(() => result.current.sendInteraction(interaction))

    expect(flush()).toEqual([{...interaction, viewContext: 'feed'}])
  })
})

describe('useFeedItemFeedback', () => {
  const item: FeedItem = {
    uri: POST_URI,
    authorDid: 'did:plc:author',
    feedContext: 'context',
    reqId: 'req',
    via: undefined,
  }

  function renderItem(feedItem: FeedItem | undefined) {
    function Wrapper({children}: {children: React.ReactNode}) {
      const feedback = useFeedFeedback(discover, true, 'feed')
      return (
        <FeedFeedbackProvider value={feedback}>
          <FeedItemProvider value={feedItem}>{children}</FeedItemProvider>
        </FeedFeedbackProvider>
      )
    }
    return renderHook(() => useFeedItemFeedback(), {wrapper: Wrapper}).result
  }

  it('sends events about the feed item it is inside', () => {
    const result = renderItem(item)
    act(() => {
      result.current.send('app.bsky.feed.defs#interactionLike')
      result.current.sendUnspecced({type: 'save'})
    })

    expect(flush()).toEqual([
      {
        item: POST_URI,
        event: 'app.bsky.feed.defs#interactionLike',
        feedContext: 'context',
        reqId: 'req',
        viewContext: 'feed',
      },
      {
        item: POST_URI,
        event: 'app.bsky.feed.defs#interactionUnspecced',
        feedContext: 'context',
        reqId: 'req',
        payload: {type: 'save'},
        viewContext: 'feed',
      },
    ])
  })

  it('sends a show less reason with the same attribution as requestLess', () => {
    const result = renderItem(item)
    act(() => {
      result.current.send('app.bsky.feed.defs#requestLess')
    })
    /*
     * The reason dialog is mounted outside of the feed, so it holds on to the
     * menu's `sendUnspecced` and calls it later.
     */
    const {sendUnspecced} = result.current
    act(() => {
      sendUnspecced({type: 'showLess', reason: 'topic'})
    })

    expect(flush()).toEqual([
      {
        item: POST_URI,
        event: 'app.bsky.feed.defs#requestLess',
        feedContext: 'context',
        reqId: 'req',
        viewContext: 'feed',
      },
      {
        item: POST_URI,
        event: 'app.bsky.feed.defs#interactionUnspecced',
        feedContext: 'context',
        reqId: 'req',
        payload: {type: 'showLess', reason: 'topic'},
        viewContext: 'feed',
      },
    ])
  })

  it('sends nothing outside a feed item', () => {
    const result = renderItem(undefined)
    act(() => {
      result.current.send('app.bsky.feed.defs#interactionLike')
      result.current.sendUnspecced({type: 'save'})
    })

    expect(result.current.item).toBeUndefined()
    expect(flush()).toEqual([])
  })
})

describe('canAskShowLessReason', () => {
  it.each([
    `feedgen|${PROD_DEFAULT_FEED('whats-hot')}`,
    `feedgen|${STAGING_DEFAULT_FEED('whats-hot')}`,
  ] as const)('asks on Discover: %s', feed => {
    expect(canAskShowLessReason(feed)).toBe(true)
  })

  it.each([
    `feedgen|${PROD_DEFAULT_FEED('thevids')}`,
    `feedgen|${PROD_DEFAULT_FEED('atmosphere-activity')}`,
    `feedgen|${THIRD_PARTY_FEED_URI}`,
    'following',
    undefined,
  ] as const)('does not ask elsewhere: %s', feed => {
    expect(canAskShowLessReason(feed)).toBe(false)
  })
})
