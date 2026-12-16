import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react'
import {AppState, type AppStateStatus} from 'react-native'
import {AtUri, type AtUriString, type DidString} from '@atproto/syntax'
import throttle from 'lodash.throttle'

import {
  BSKY_FEED_OWNER_DIDS,
  PROD_FEEDS,
  STAGING_FEEDS,
  TRENDING_DID,
} from '#/lib/constants'
import {type FeedSourceInfo, isFeedSourceFeedInfo} from '#/state/queries/feed'
import {
  type FeedDescriptor,
  type FeedPostSliceItem,
} from '#/state/queries/post-feed'
import {
  useFirstPartyProxyClient,
  useThirdPartyProxyClient,
} from '#/state/session'
import {getItemsForFeedback} from '#/view/com/posts/PostFeed'
import {useAnalytics} from '#/analytics'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

export const FEEDBACK_FEEDS = [...PROD_FEEDS, ...STAGING_FEEDS]

export const THIRD_PARTY_ALLOWED_INTERACTIONS = new Set<
  app.bsky.feed.defs.Interaction['event']
>([
  // These are explicit actions and are therefore fine to send.
  'app.bsky.feed.defs#requestLess',
  'app.bsky.feed.defs#requestMore',
  // These can be inferred from the firehose and are therefore fine to send.
  'app.bsky.feed.defs#interactionLike',
  'app.bsky.feed.defs#interactionQuote',
  'app.bsky.feed.defs#interactionReply',
  'app.bsky.feed.defs#interactionRepost',
  'app.bsky.feed.defs#interactionFollow',
  // This can be inferred from pagination requests for everything except the very last page
  // so it is fine to send. It is crucial for third party algorithmic feeds to receive these.
  'app.bsky.feed.defs#interactionSeen',
])

/**
 * The `payload` of an `interactionUnspecced` event. This is an implicit
 * contract with Bluesky's own feeds, like our metrics: the lexicon leaves the
 * shape open so we can add signals without a lexicon change. Third-party feeds
 * never receive these events (see `isInteractionAllowed`).
 *
 * The item is the post the action was taken on. Actions with an undo send the
 * undo as its own type, so the feed can reverse the signal.
 */
export type UnspeccedInteractionPayload =
  | {type: 'save'}
  | {type: 'unsave'}
  | {type: 'hide'}
  | {type: 'blockAuthor'}
  | {type: 'muteAuthor'}
  | {type: 'unmuteAuthor'}
  /** `reason` is the report option the user picked. */
  | {type: 'report'; reason?: string}

/**
 * An `interactionUnspecced` event about `item`, the post the action was taken
 * on.
 */
export function unspeccedInteraction({
  item,
  feedContext,
  reqId,
  payload,
}: {
  item: app.bsky.feed.defs.Interaction['item']
  feedContext: string | undefined
  reqId: string | undefined
  payload: UnspeccedInteractionPayload
}): app.bsky.feed.defs.Interaction {
  return {
    item,
    event: 'app.bsky.feed.defs#interactionUnspecced',
    feedContext,
    reqId,
    payload,
  }
}

/**
 * Where an interaction happened, sent to the feed as `viewContext`. `thread` is
 * the thread screen opened by tapping a post in a feed.
 */
export type FeedFeedbackViewContext = 'feed' | 'thread'

export type StateContext = {
  enabled: boolean
  onItemSeen: (item: any) => void
  sendInteraction: (interaction: app.bsky.feed.defs.Interaction) => void
  feedDescriptor: FeedDescriptor | undefined
  feedSourceInfo: FeedSourceInfo | undefined
}

const stateContext = createContext<StateContext>({
  enabled: false,
  onItemSeen: (_item: any) => {},
  sendInteraction: (_interaction: app.bsky.feed.defs.Interaction) => {},
  feedDescriptor: undefined,
  feedSourceInfo: undefined,
})
stateContext.displayName = 'FeedFeedbackContext'

export function useFeedFeedback(
  feedSourceInfo: FeedSourceInfo | undefined,
  hasSession: boolean,
  viewContext: FeedFeedbackViewContext,
) {
  const feed =
    !!feedSourceInfo && isFeedSourceFeedInfo(feedSourceInfo)
      ? feedSourceInfo
      : undefined

  const isDiscover = isDiscoverFeed(feed?.feedDescriptor)
  const acceptsInteractions = Boolean(isDiscover || feed?.acceptsInteractions)
  const {enabled, sendInteraction} = useFeedFeedbackCore({
    feedUri: feed?.uri,
    feedDid: feed?.view?.did,
    enabled: acceptsInteractions && hasSession,
    viewContext,
  })
  /** Slice item identity maps to feed (re)fetches, not individual renders. */
  const history = useRef<WeakSet<FeedPostSliceItem>>(new WeakSet())

  const onItemSeen = useCallback(
    (feedItem: any) => {
      if (!enabled) {
        return
      }
      const items = getItemsForFeedback(feedItem)
      for (const {item: postItem, feedContext, reqId} of items) {
        if (!history.current.has(postItem)) {
          history.current.add(postItem)
          sendInteraction({
            item: postItem.uri,
            event: 'app.bsky.feed.defs#interactionSeen',
            feedContext,
            reqId,
          })
        }
      }
    },
    [enabled, sendInteraction],
  )

  return useMemo(() => {
    return {
      enabled,
      // pass this method to the <List> onItemSeen
      onItemSeen,
      // call on various events
      // queues the event to be sent with the throttled sendToFeed call
      sendInteraction,
      feedDescriptor: feed?.feedDescriptor,
      feedSourceInfo: typeof feed === 'object' ? feed : undefined,
    }
  }, [enabled, onItemSeen, sendInteraction, feed])
}

/** Sends feedback without requiring feed metadata or post-feed rows. */
export function useFeedFeedbackCore({
  feedUri,
  feedDid: proxyDid,
  enabled: isEnabled,
  viewContext,
}: {
  feedUri: string | undefined
  /** The generator's service DID, not the account that owns the feed record. */
  feedDid: string | undefined
  enabled: boolean
  viewContext: FeedFeedbackViewContext
}) {
  const ax = useAnalytics()
  const logger = ax.logger.useChild(ax.logger.Context.FeedFeedback)
  const firstPartyClient = useFirstPartyProxyClient()
  const thirdPartyClient = useThirdPartyProxyClient()
  // only our own feed generators get the device and session IDs
  const client =
    feedUri && isFirstPartyFeed(feedUri) ? firstPartyClient : thirdPartyClient

  const enabled = Boolean(isEnabled && feedUri && proxyDid)
  const feedDescriptor: FeedDescriptor | undefined = feedUri
    ? `feedgen|${feedUri}`
    : undefined

  /*
   * Keyed by `toKey` so the same interaction is only sent once per batch.
   * Re-adding a key moves it to the end, so a toggle like save, unsave, save
   * arrives as unsave then save, and the last event is the current state.
   */
  const queue = useRef<Map<string, app.bsky.feed.defs.Interaction>>(new Map())
  const history = useRef<WeakSet<app.bsky.feed.defs.Interaction>>(new WeakSet())

  const flushEvents = useCallback(
    (stats: AggregatedStats | null, feedDescriptor: string) => {
      if (stats === null) {
        return
      }

      if (stats.clickthroughCount > 0) {
        ax.metric('feed:clickthrough', {
          count: stats.clickthroughCount,
          feed: feedDescriptor,
        })
        stats.clickthroughCount = 0
      }

      if (stats.engagedCount > 0) {
        ax.metric('feed:engaged', {
          count: stats.engagedCount,
          feed: feedDescriptor,
        })
        stats.engagedCount = 0
      }

      if (stats.seenCount > 0) {
        ax.metric('feed:seen', {
          count: stats.seenCount,
          feed: feedDescriptor,
        })
        stats.seenCount = 0
      }
    },
    [ax],
  )

  const aggregatedStats = useRef<AggregatedStats | null>(null)
  const throttledFlushAggregatedStats = useMemo(
    () =>
      throttle(
        () => flushEvents(aggregatedStats.current, feedDescriptor ?? 'unknown'),
        45e3,
        {
          leading: true, // The outer call is already throttled somewhat.
          trailing: true,
        },
      ),
    [feedDescriptor, flushEvents],
  )

  const sendToFeedNoDelay = useCallback(() => {
    const interactions = Array.from(queue.current.values(), interaction => ({
      ...interaction,
      viewContext,
    }))
    queue.current.clear()

    const interactionsToSend = interactions.filter(
      interaction =>
        interaction.event &&
        isInteractionAllowed(enabled, feedDescriptor, interaction.event),
    )

    if (interactionsToSend.length === 0) {
      return
    }

    /*
     * Send to the feed. Interactions go to the feed generator rather than the
     * appview, which the agent did by setting `atproto-proxy` by hand; the
     * client's per-call `service` option writes that same header.
     */
    client
      .call(
        app.bsky.feed.sendInteractions,
        {
          interactions: interactionsToSend,
          feed: feedUri as AtUriString | undefined,
        },
        {service: `${proxyDid as DidString}#bsky_fg`},
      )
      .catch(() => {}) // ignore upstream errors

    if (aggregatedStats.current === null) {
      aggregatedStats.current = createAggregatedStats()
    }
    sendOrAggregateInteractionsForStats(
      aggregatedStats.current,
      interactionsToSend,
    )
    throttledFlushAggregatedStats()
    logger.debug('flushed')
  }, [
    client,
    throttledFlushAggregatedStats,
    proxyDid,
    enabled,
    feedUri,
    feedDescriptor,
    viewContext,
  ])

  const sendToFeed = useMemo(
    () =>
      throttle(sendToFeedNoDelay, 10e3, {
        leading: false,
        trailing: true,
      }),
    [sendToFeedNoDelay],
  )

  useEffect(() => {
    if (!enabled) {
      return
    }
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'background') {
        sendToFeed.flush()
      }
    })
    return () => sub.remove()
  }, [enabled, sendToFeed])

  const sendInteraction = useCallback(
    (interaction: app.bsky.feed.defs.Interaction) => {
      if (!enabled) {
        return
      }
      if (!history.current.has(interaction)) {
        history.current.add(interaction)
        enqueue(queue.current, interaction)
        sendToFeed()
      }
    },
    [enabled, sendToFeed],
  )

  return {enabled, sendInteraction}
}

export const FeedFeedbackProvider = stateContext.Provider

export function useFeedFeedbackContext() {
  return useContext(stateContext)
}

/**
 * A post as it was shown in a feed. Feed items provide this, so that the
 * controls inside them can send feed feedback about the post without it being
 * passed down as props.
 */
export type FeedItem = {
  uri: app.bsky.feed.defs.Interaction['item']
  authorDid: string
  feedContext: string | undefined
  reqId: string | undefined
  /**
   * The repost the post was shown through, if any. Likes and reposts record it
   * as `via`.
   */
  via: {uri: string; cid: string} | undefined
}

/**
 * The `via` for a feed item shown because of `reason`: the repost, if it was
 * shown as one.
 */
export function repostVia(reason: unknown): FeedItem['via'] {
  if (
    bsky.isType(app.bsky.feed.defs.reasonRepost, reason) &&
    reason.uri &&
    reason.cid
  ) {
    return {uri: reason.uri, cid: reason.cid}
  }
}

const feedItemContext = createContext<FeedItem | undefined>(undefined)
feedItemContext.displayName = 'FeedItemContext'

export const FeedItemProvider = feedItemContext.Provider

/**
 * The feed item this component is inside of, with helpers that send feed
 * feedback about it. Outside a feed item, `item` is undefined and the helpers
 * do nothing.
 */
export function useFeedItemFeedback() {
  const {sendInteraction, feedDescriptor} = useFeedFeedbackContext()
  const item = useContext(feedItemContext)

  const send = (event: app.bsky.feed.defs.Interaction['event']) => {
    if (!item) return
    sendInteraction({
      item: item.uri,
      event,
      feedContext: item.feedContext,
      reqId: item.reqId,
    })
  }

  const sendUnspecced = (payload: UnspeccedInteractionPayload) => {
    if (!item) return
    sendInteraction(
      unspeccedInteraction({
        item: item.uri,
        feedContext: item.feedContext,
        reqId: item.reqId,
        payload,
      }),
    )
  }

  return {item, feedDescriptor, send, sendUnspecced}
}

// TODO
// We will introduce a permissions framework for 3p feeds to
// take advantage of the feed feedback API. Until that's in
// place, we're hardcoding it to the discover and trending feeds.
// -prf
export function isDiscoverFeed(feed?: FeedDescriptor) {
  return !!feed && FEEDBACK_FEEDS.includes(feed)
}

export function isTrendingFeed(feed?: FeedDescriptor) {
  return !!feed && feed.startsWith(`feedgen|at://${TRENDING_DID}/`)
}

/** `feedUri` can come straight from server data, so a bad one must not throw. */
function isFirstPartyFeed(feedUri: string) {
  const feed: FeedDescriptor = `feedgen|${feedUri}`
  if (isDiscoverFeed(feed) || isTrendingFeed(feed)) return true
  try {
    return BSKY_FEED_OWNER_DIDS.includes(new AtUri(feedUri).host)
  } catch {
    return false
  }
}

function isInteractionAllowed(
  enabled: boolean,
  feed: FeedDescriptor | undefined,
  interaction: app.bsky.feed.defs.Interaction['event'],
) {
  if (!enabled || !feed) {
    return false
  }
  if (isDiscoverFeed(feed) || isTrendingFeed(feed)) {
    return true
  }
  return THIRD_PARTY_ALLOWED_INTERACTIONS.has(interaction)
}

function enqueue(
  queue: Map<string, app.bsky.feed.defs.Interaction>,
  interaction: app.bsky.feed.defs.Interaction,
) {
  const key = toKey(interaction)
  queue.delete(key)
  queue.set(key, interaction)
}

function toKey(interaction: app.bsky.feed.defs.Interaction): string {
  return JSON.stringify([
    interaction.item,
    interaction.event,
    interaction.feedContext ?? '',
    interaction.reqId ?? '',
    interaction.payload ?? null,
  ])
}

type AggregatedStats = {
  clickthroughCount: number
  engagedCount: number
  seenCount: number
}

function createAggregatedStats(): AggregatedStats {
  return {
    clickthroughCount: 0,
    engagedCount: 0,
    seenCount: 0,
  }
}

function sendOrAggregateInteractionsForStats(
  stats: AggregatedStats,
  interactions: app.bsky.feed.defs.Interaction[],
) {
  for (let interaction of interactions) {
    switch (interaction.event) {
      // The events are aggregated and sent later in batches.
      case 'app.bsky.feed.defs#clickthroughAuthor':
      case 'app.bsky.feed.defs#clickthroughEmbed':
      case 'app.bsky.feed.defs#clickthroughItem':
      case 'app.bsky.feed.defs#clickthroughReposter': {
        stats.clickthroughCount++
        break
      }
      case 'app.bsky.feed.defs#interactionLike':
      case 'app.bsky.feed.defs#interactionQuote':
      case 'app.bsky.feed.defs#interactionReply':
      case 'app.bsky.feed.defs#interactionRepost':
      case 'app.bsky.feed.defs#interactionShare': {
        stats.engagedCount++
        break
      }
      case 'app.bsky.feed.defs#interactionSeen': {
        stats.seenCount++
        break
      }
    }
  }
}
