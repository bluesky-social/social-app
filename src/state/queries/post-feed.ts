import {useCallback, useRef} from 'react'
import {AppState} from 'react-native'
import {type Client} from '@atproto/lex'
import {type AtIdentifierString, AtUri, type AtUriString} from '@atproto/syntax'
import {
  moderatePost,
  type ModerationDecision,
  type ModerationPrefs,
} from '@bsky/sdk/moderation'
import {
  type InfiniteData,
  type QueryClient,
  type QueryKey,
  useInfiniteQuery,
} from '@tanstack/react-query'

import {AuthorFeedAPI} from '#/lib/api/feed/author'
import {CustomFeedAPI} from '#/lib/api/feed/custom'
import {DemoFeedAPI} from '#/lib/api/feed/demo'
import {FollowingFeedAPI} from '#/lib/api/feed/following'
import {HomeFeedAPI} from '#/lib/api/feed/home'
import {LikesFeedAPI} from '#/lib/api/feed/likes'
import {ListFeedAPI} from '#/lib/api/feed/list'
import {MergeFeedAPI} from '#/lib/api/feed/merge'
import {PostListFeedAPI} from '#/lib/api/feed/posts'
import {type FeedAPI, type ReasonFeedSource} from '#/lib/api/feed/types'
import {aggregateUserInterests} from '#/lib/api/feed/utils'
import {
  createFeedViewPostsSlices,
  type FeedPostNumbering,
  FeedTuner,
  type FeedTunerFn,
  type FeedViewPostsSlice,
  type ValidFeedPostNumbering,
} from '#/lib/api/feed-manip'
import {DISCOVER_FEED_URI} from '#/lib/constants'
import {type EnhancedPost, type Enhancer, useEnhancer} from '#/lib/enhance'
import {logger} from '#/logger'
import {STALE} from '#/state/queries'
import {DEFAULT_LOGGED_OUT_PREFERENCES} from '#/state/queries/preferences/const'
import {useAppviewClient, useSession} from '#/state/session'
import * as userActionHistory from '#/state/userActionHistory'
import {KnownError} from '#/view/com/posts/PostFeedErrorMessage'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {useFeedTuners} from '../preferences/feed-tuners'
import {useModerationOpts} from '../preferences/moderation-opts'
import {usePreferencesQuery} from './preferences'
import {
  didOrHandleUriMatches,
  embedViewRecordToPostView,
  getEmbeddedPost,
  hasReachedPageFillLimit,
  useAutoPagination,
} from './util'

type ActorDid = string
export type AuthorFilter =
  | 'posts_with_replies'
  | 'posts_and_replies_only'
  | 'posts_no_replies'
  | 'posts_and_author_threads'
  | 'posts_with_media'
  | 'posts_with_video'
type FeedUri = string
type ListUri = string
type PostsUriList = string

export type FeedDescriptor =
  | 'following'
  | `author|${ActorDid}|${AuthorFilter}`
  | `feedgen|${FeedUri}`
  | `likes|${ActorDid}`
  | `list|${ListUri}`
  | `posts|${PostsUriList}`
  | 'demo'
export interface FeedParams {
  mergeFeedEnabled?: boolean
  mergeFeedSources?: string[]
  feedCacheKey?: 'discover' | 'explore' | undefined
}

type RQPageParam = {cursor: string | undefined; api: FeedAPI} | undefined

export const RQKEY_ROOT = 'post-feed'
export function RQKEY(feedDesc: FeedDescriptor, params?: FeedParams) {
  return [RQKEY_ROOT, feedDesc, params || {}]
}

export interface FeedPostSliceItem {
  _reactKey: string
  uri: AtUriString
  /** An `EnhancedPost` when it comes from `usePostFeedQuery`. */
  post: app.bsky.feed.defs.PostView
  record: app.bsky.feed.post.Main
  postNumbering?: FeedPostNumbering
  moderation: ModerationDecision
  parentAuthor?: app.bsky.actor.defs.ProfileViewBasic
  isParentBlocked?: boolean
  isParentNotFound?: boolean
}

export interface FeedPostSlice {
  _isFeedPostSlice: boolean
  _reactKey: string
  items: FeedPostSliceItem[]
  isIncompleteThread: boolean
  isFallbackMarker: boolean
  feedContext: string | undefined
  reqId: string | undefined
  feedPostUri: string
  reason?:
    | app.bsky.feed.defs.ReasonRepost
    | app.bsky.feed.defs.ReasonPin
    | ReasonFeedSource
    | {[k: string]: unknown; $type: string}
}

export interface FeedPageUnselected {
  api: FeedAPI
  cursor: string | undefined
  feed: app.bsky.feed.defs.FeedViewPost[]
  fetchedAt: number
}

export interface FeedPage {
  api: FeedAPI
  tuner: FeedTuner
  cursor: string | undefined
  slices: FeedPostSlice[]
  fetchedAt: number
}

/**
 * The number of posts we ask for in a single "page" of results. Since we filter
 * out unwanted content, a page can end up with fewer. If it ends up with fewer
 * than half, `useAutoPagination` fetches another page.
 */
const MIN_POSTS = 30

export function usePostFeedQuery(
  feedDesc: FeedDescriptor,
  params?: FeedParams,
  opts?: {enabled?: boolean; ignoreFilterFor?: string},
) {
  const feedTuners = useFeedTuners(feedDesc)
  const moderationOpts = useModerationOpts()
  const {data: preferences} = usePreferencesQuery()
  /**
   * Load bearing: we need to await AA state or risk FOUC. This marginally
   * delays feeds, but AA state is fetched immediately on load and is then
   * available for the remainder of the session, so this delay only affects cold
   * loads. -esb
   */
  const enabled =
    opts?.enabled !== false && Boolean(moderationOpts) && Boolean(preferences)
  const userInterests = aggregateUserInterests(preferences)
  const followingPinnedIndex =
    preferences?.savedFeeds?.findIndex(
      f => f.pinned && f.value === 'following',
    ) ?? -1
  const enableFollowingToDiscoverFallback = followingPinnedIndex === 0
  const {hasSession} = useSession()
  const client = useAppviewClient()
  const enhance = useEnhancer()
  const lastRun = useRef<{
    data: InfiniteData<FeedPageUnselected>
    feedTuners: FeedTunerFn[]
    tuned: FeedViewPostsSlice[][]
  } | null>(null)
  const isDiscover = feedDesc.includes(DISCOVER_FEED_URI)

  /**
   * The number of posts to fetch in a single request. Because we filter
   * unwanted content, we may over-fetch here to try and fill pages by
   * `MIN_POSTS`. But if you're doing this, ask @why if it's ok first.
   */
  const fetchLimit = MIN_POSTS

  const ignoreFilterFor = opts?.ignoreFilterFor

  const query = useInfiniteQuery<
    FeedPageUnselected,
    Error,
    InfiniteData<FeedPage>,
    QueryKey,
    RQPageParam
  >({
    enabled,
    staleTime: STALE.INFINITY,
    queryKey: RQKEY(feedDesc, params),
    async queryFn({pageParam}: {pageParam: RQPageParam}) {
      logger.debug('usePostFeedQuery', {feedDesc, cursor: pageParam?.cursor})
      const {api, cursor} = pageParam
        ? pageParam
        : {
            api: createApi({
              feedDesc,
              feedParams: params || {},
              feedTuners,
              client,
              // Not in the query key because they don't change:
              userInterests,
              // Not in the query key. Reacting to it switching isn't important:
              enableFollowingToDiscoverFallback,
            }),
            cursor: undefined,
          }

      const res = await api.fetch({cursor, limit: fetchLimit})

      /*
       * If this is a public view, we need to check if posts fail moderation.
       * If all fail, we throw an error. If only some fail, we continue and let
       * moderations happen later, which results in some posts being shown and
       * some not.
       */
      if (!hasSession) {
        assertSomePostsPassModeration(
          res.feed,
          preferences?.moderationPrefs ||
            DEFAULT_LOGGED_OUT_PREFERENCES.moderationPrefs,
        )
      }

      return {
        api,
        cursor: res.cursor,
        feed: res.feed,
        fetchedAt: Date.now(),
      }
    },
    initialPageParam: undefined,
    getNextPageParam: lastPage =>
      lastPage.cursor
        ? {
            api: lastPage.api,
            cursor: lastPage.cursor,
          }
        : undefined,
    select: useCallback(
      (data: InfiniteData<FeedPageUnselected, RQPageParam>) => {
        const tuner = new FeedTuner(feedTuners)

        /*
         * Tuning is stateful (it dedupes across pages), so pages are tuned in
         * order. Pages already tuned by the last run are reused, replaying them
         * through the tuner to keep its state in sync.
         */
        const tuned: FeedViewPostsSlice[][] = []
        const last = lastRun.current
        if (last && last.feedTuners === feedTuners) {
          for (let i = 0; i < data.pages.length; i++) {
            if (data.pages[i] && last.data.pages[i] === data.pages[i]) {
              tuned.push(last.tuned[i])
              tuner.tune(data.pages[i].feed)
              continue
            }
            break
          }
        }
        for (const page of data.pages.slice(tuned.length)) {
          tuned.push(tuner.tune(page.feed))
        }
        lastRun.current = {data, feedTuners, tuned}

        /*
         * Enhancing is cheap and runs on every select: it applies local
         * changes (likes, mutes...) and moderation, and reuses the previous
         * slice object whenever none of its posts changed.
         */
        return {
          pageParams: data.pageParams,
          pages: data.pages.map((page, i) => ({
            api: page.api,
            tuner,
            cursor: page.cursor,
            fetchedAt: page.fetchedAt,
            slices: tuned[i]
              .map(slice =>
                toFeedPostSlice(slice, enhance, {ignoreFilterFor, isDiscover}),
              )
              .filter(n => !!n),
          })),
        }
      },
      [feedTuners, enhance, ignoreFilterFor, isDiscover],
    ),
  })

  let itemCount = 0
  for (const page of query.data?.pages || []) {
    for (const slice of page.slices) {
      itemCount += slice.items.length
    }
  }
  /**
   * Repost-heavy profiles can leave Replies sparse even with server filtering.
   * Keep this five-request hard stop Replies-only; other feeds can be sparse
   * due to moderation but retain their existing pagination behavior.
   */
  const isPageFillLimited =
    feedDesc.startsWith('author|') &&
    feedDesc.endsWith('|posts_and_replies_only') &&
    hasReachedPageFillLimit(query.data?.pages, MIN_POSTS)
  /*
   * Must not close over `query`, which is new whenever `select` re-runs (e.g.
   * on every like): PostFeed's renderItem depends on this, and a new
   * renderItem re-renders every row.
   */
  const {fetchNextPage: fetchNextQueryPage} = query
  const fetchNextPage = useCallback(
    (...args: Parameters<typeof fetchNextQueryPage>) =>
      isPageFillLimited
        ? Promise.resolve(undefined)
        : fetchNextQueryPage(...args),
    [isPageFillLimited, fetchNextQueryPage],
  )
  const paginatedQuery = {
    ...query,
    isPageFillLimited,
    hasNextPage: query.hasNextPage && !isPageFillLimited,
    fetchNextPage,
  }
  useAutoPagination(paginatedQuery, itemCount, MIN_POSTS)

  return paginatedQuery
}

type CachedSlice = {
  posts: EnhancedPost[]
  ignoreFilterFor: string | undefined
  result: FeedPostSlice | undefined
}

const sliceCache = new WeakMap<FeedViewPostsSlice, CachedSlice>()
const seenSlices = new WeakSet<FeedViewPostsSlice>()

/**
 * Returns undefined when moderation filters the slice out. Moderation runs on
 * the enhanced posts, so a new mute or block hides the slice without a refetch.
 */
function toFeedPostSlice(
  slice: FeedViewPostsSlice,
  enhance: Enhancer,
  {
    ignoreFilterFor,
    isDiscover,
  }: {ignoreFilterFor: string | undefined; isDiscover: boolean},
): FeedPostSlice | undefined {
  const posts = slice.items.map(item => enhance.post(item.post))
  const cached = sliceCache.get(slice)
  if (
    cached &&
    cached.ignoreFilterFor === ignoreFilterFor &&
    cached.posts.every((post, i) => post === posts[i])
  ) {
    return cached.result
  }

  const result = buildFeedPostSlice(slice, posts, ignoreFilterFor)
  sliceCache.set(slice, {posts, ignoreFilterFor, result})

  if (result && isDiscover && !seenSlices.has(slice)) {
    seenSlices.add(slice)
    userActionHistory.seen(
      posts.map(post => ({
        feedContext: slice.feedContext,
        reqId: slice.reqId,
        likeCount: post.likeCount ?? 0,
        repostCount: post.repostCount ?? 0,
        replyCount: post.replyCount ?? 0,
        isFollowedBy: Boolean(post.author.viewer?.followedBy),
        uri: post.uri,
      })),
    )
  }
  return result
}

function buildFeedPostSlice(
  slice: FeedViewPostsSlice,
  posts: EnhancedPost[],
  ignoreFilterFor: string | undefined,
): FeedPostSlice | undefined {
  const moderations = posts.map(post => post.moderation)
  for (let i = 0; i < posts.length; i++) {
    const ignoreFilter = posts[i].author.did === ignoreFilterFor
    if (ignoreFilter) {
      /*
       * Remove mutes to avoid confused UIs. A copy, because the decision is
       * cached on the enhanced post.
       */
      const decision = moderations[i]
      moderations[i] = Object.assign(
        Object.create(Object.getPrototypeOf(decision)) as ModerationDecision,
        decision,
        {causes: decision.causes.filter(cause => cause.type !== 'muted')},
      )
    }
    if (!ignoreFilter && moderations[i].ui('contentList').filter) {
      return undefined
    }
  }

  return {
    _reactKey: slice._reactKey,
    _isFeedPostSlice: true,
    isIncompleteThread: slice.isIncompleteThread,
    isFallbackMarker: slice.isFallbackMarker,
    feedContext: slice.feedContext,
    reqId: slice.reqId,
    reason: slice.reason,
    feedPostUri: slice.feedPostUri,
    items: slice.items.map((item, i) => ({
      _reactKey: `${slice._reactKey}-${i}-${item.post.uri}`,
      uri: item.post.uri,
      post: posts[i],
      record: item.record,
      postNumbering: item.postNumbering,
      moderation: moderations[i],
      parentAuthor: item.parentAuthor,
      isParentBlocked: item.isParentBlocked,
      isParentNotFound: item.isParentNotFound,
    })),
  }
}

export async function pollLatest(page: FeedPage | undefined) {
  if (!page) {
    return false
  }
  if (AppState.currentState !== 'active') {
    return
  }

  logger.debug('usePostFeedQuery: pollLatest')
  const post = await page.api.peekLatest()
  if (post) {
    const slices = page.tuner.tune([post], {
      dryRun: true,
    })
    if (slices[0]) {
      return true
    }
  }

  return false
}

function createApi({
  feedDesc,
  feedParams,
  feedTuners,
  userInterests,
  client,
  enableFollowingToDiscoverFallback,
}: {
  feedDesc: FeedDescriptor
  feedParams: FeedParams
  feedTuners: FeedTunerFn[]
  userInterests?: string
  client: Client
  enableFollowingToDiscoverFallback: boolean
}) {
  if (feedDesc === 'following') {
    if (feedParams.mergeFeedEnabled) {
      return new MergeFeedAPI({
        client,
        feedParams,
        feedTuners,
        userInterests,
      })
    } else {
      if (enableFollowingToDiscoverFallback) {
        return new HomeFeedAPI({client, userInterests})
      } else {
        return new FollowingFeedAPI({client})
      }
    }
  } else if (feedDesc.startsWith('author')) {
    const [__, actor, filter] = feedDesc.split('|')
    /*
     * The descriptor is split out of an internally-built string, so neither the
     * actor identifier nor the filter token is narrowed by the compiler here.
     */
    return new AuthorFeedAPI({
      client,
      feedParams: {actor: actor as AtIdentifierString, filter},
    })
  } else if (feedDesc.startsWith('likes')) {
    const [__, actor] = feedDesc.split('|')
    return new LikesFeedAPI({
      client,
      feedParams: {actor: actor as AtIdentifierString},
    })
  } else if (feedDesc.startsWith('feedgen')) {
    const [__, feed] = feedDesc.split('|')
    return new CustomFeedAPI({
      client,
      feedParams: {feed: feed as AtUriString},
      userInterests,
    })
  } else if (feedDesc.startsWith('list')) {
    const [__, list] = feedDesc.split('|')
    return new ListFeedAPI({client, feedParams: {list: list as AtUriString}})
  } else if (feedDesc.startsWith('posts')) {
    const [__, uriList] = feedDesc.split('|')
    return new PostListFeedAPI({
      client,
      feedParams: {uris: uriList.split(',').filter(Boolean) as AtUriString[]},
    })
  } else if (feedDesc === 'demo') {
    return new DemoFeedAPI({client})
  } else {
    // shouldnt happen
    return new FollowingFeedAPI({client})
  }
}

export function* findAllPostsInQueryData(
  queryClient: QueryClient,
  uri: string,
): Generator<app.bsky.feed.defs.PostView, undefined> {
  const atUri = new AtUri(uri)

  const queryDatas = queryClient.getQueriesData<
    InfiniteData<FeedPageUnselected>
  >({
    queryKey: [RQKEY_ROOT],
  })
  for (const [_queryKey, queryData] of queryDatas) {
    if (!queryData?.pages) {
      continue
    }
    for (const page of queryData?.pages) {
      for (const item of page.feed) {
        if (didOrHandleUriMatches(atUri, item.post)) {
          yield item.post
        }

        const quotedPost = getEmbeddedPost(item.post.embed)
        if (quotedPost && didOrHandleUriMatches(atUri, quotedPost)) {
          yield embedViewRecordToPostView(quotedPost)
        }

        if (bsky.isType(app.bsky.feed.defs.postView, item.reply?.parent)) {
          if (didOrHandleUriMatches(atUri, item.reply.parent)) {
            yield item.reply.parent
          }

          const parentQuotedPost = getEmbeddedPost(item.reply.parent.embed)
          if (
            parentQuotedPost &&
            didOrHandleUriMatches(atUri, parentQuotedPost)
          ) {
            yield embedViewRecordToPostView(parentQuotedPost)
          }
        }

        if (bsky.isType(app.bsky.feed.defs.postView, item.reply?.root)) {
          if (didOrHandleUriMatches(atUri, item.reply.root)) {
            yield item.reply.root
          }

          const rootQuotedPost = getEmbeddedPost(item.reply.root.embed)
          if (rootQuotedPost && didOrHandleUriMatches(atUri, rootQuotedPost)) {
            yield embedViewRecordToPostView(rootQuotedPost)
          }
        }
      }
    }
  }
}

export function findPostNumberingInQueryData(
  queryClient: QueryClient,
  uri: string,
): ValidFeedPostNumbering | undefined {
  const atUri = new AtUri(uri)
  const queryDatas = queryClient.getQueriesData<
    InfiniteData<FeedPageUnselected>
  >({
    queryKey: [RQKEY_ROOT],
  })

  for (const [_queryKey, queryData] of queryDatas) {
    if (!queryData?.pages) continue

    for (const page of queryData.pages) {
      for (const slice of createFeedViewPostsSlices(page.feed)) {
        for (const item of slice.items) {
          if (item.postNumbering && didOrHandleUriMatches(atUri, item.post)) {
            return item.postNumbering
          }
        }
      }
    }
  }
}

function assertSomePostsPassModeration(
  feed: app.bsky.feed.defs.FeedViewPost[],
  moderationPrefs: ModerationPrefs,
) {
  // no posts in this feed
  if (feed.length === 0) return true

  // assume false
  let somePostsPassModeration = false

  for (const item of feed) {
    const moderation = moderatePost(item.post, {
      userDid: undefined,
      prefs: moderationPrefs,
    })

    if (!moderation.ui('contentList').filter) {
      // we have a sfw post
      somePostsPassModeration = true
    }
  }

  if (!somePostsPassModeration) {
    throw new Error(KnownError.FeedSignedInOnly)
  }
}

export function resetPostsFeedQueries(queryClient: QueryClient, timeout = 0) {
  setTimeout(() => {
    queryClient.resetQueries({
      predicate: query => query.queryKey[0] === RQKEY_ROOT,
    })
  }, timeout)
}

export function resetProfilePostsQueries(
  queryClient: QueryClient,
  did: string,
  timeout = 0,
) {
  setTimeout(() => {
    queryClient.resetQueries({
      predicate: query =>
        !!(
          query.queryKey[0] === RQKEY_ROOT &&
          (query.queryKey[1] as string)?.includes(did)
        ),
    })
  }, timeout)
}

export function isFeedPostSlice(v: any): v is FeedPostSlice {
  return (
    v && typeof v === 'object' && '_isFeedPostSlice' in v && v._isFeedPostSlice
  )
}
