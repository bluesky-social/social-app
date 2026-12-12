import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {act, renderHook} from '@testing-library/react-native'

import {
  POST_TOMBSTONE,
  updatePostShadow,
  usePostShadow,
} from '#/state/cache/post-shadow'
import {getEntityStore} from '#/state/entities'
import {stampFetchedAt} from '#/state/entities/fetchedAt'
import {APPVIEW_LAG_GRACE_MS} from '#/state/entities/ShadowTable'
import {type app} from '#/lexicons'

const URI = 'at://did:plc:alice/app.bsky.feed.post/1'
const LIKE = 'at://did:plc:me/app.bsky.feed.like/1'

function postView(
  overrides: Partial<app.bsky.feed.defs.PostView> = {},
): app.bsky.feed.defs.PostView {
  return {
    uri: URI,
    cid: 'bafy',
    author: {did: 'did:plc:alice', handle: 'alice.test'},
    record: {},
    indexedAt: '2026-12-12T00:00:00.000Z',
    likeCount: 3,
    viewer: {},
    ...overrides,
  }
}

function setup() {
  const queryClient = new QueryClient()
  const wrapper = ({children}: {children: React.ReactNode}) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return {queryClient, wrapper}
}

function liked(result: ReturnType<typeof usePostShadow>) {
  if (result === POST_TOMBSTONE) throw new Error('unexpected tombstone')
  return {like: result.viewer?.like, likeCount: result.likeCount}
}

describe('usePostShadow', () => {
  it('applies one write to every copy of the post, wherever it came from', () => {
    const {queryClient, wrapper} = setup()
    const inFeed = postView()
    // e.g. the throwaway PostView built from a quote embed's ViewRecord
    const inQuote = postView()
    const feed = renderHook(() => usePostShadow(inFeed), {wrapper})
    const quote = renderHook(() => usePostShadow(inQuote), {wrapper})

    act(() => {
      updatePostShadow(queryClient, URI, {likeUri: LIKE})
    })

    expect(liked(feed.result.current)).toEqual({like: LIKE, likeCount: 4})
    expect(liked(quote.result.current)).toEqual({like: LIKE, likeCount: 4})
  })

  it('does not double-count when the server snapshot already has the like', () => {
    const {queryClient, wrapper} = setup()
    updatePostShadow(queryClient, URI, {likeUri: LIKE})
    const fresh = postView({likeCount: 4, viewer: {like: LIKE}})
    const {result} = renderHook(() => usePostShadow(fresh), {wrapper})
    expect(liked(result.current)).toEqual({like: LIKE, likeCount: 4})
  })

  it('keeps the like over a lagging refetch, then lets the server win', () => {
    const {queryClient, wrapper} = setup()
    const now = Date.now()
    updatePostShadow(queryClient, URI, {likeUri: LIKE})

    const lagging = postView()
    stampFetchedAt(lagging, now + 1_000)
    const {result, rerender} = renderHook(
      ({post}: {post: app.bsky.feed.defs.PostView}) => usePostShadow(post),
      {wrapper, initialProps: {post: lagging}},
    )
    expect(liked(result.current)).toEqual({like: LIKE, likeCount: 4})

    // e.g. the like was removed on another device
    const authoritative = postView()
    stampFetchedAt(authoritative, now + APPVIEW_LAG_GRACE_MS + 1_000)
    rerender({post: authoritative})
    expect(liked(result.current)).toEqual({like: undefined, likeCount: 3})
  })

  it('releases the same fields when a merged post is shadowed again', () => {
    const {queryClient, wrapper} = setup()
    const now = Date.now()
    const {posts} = getEntityStore(queryClient)
    posts.update(URI, {likeUri: LIKE}, now)
    posts.update(URI, {bookmarked: true}, now + APPVIEW_LAG_GRACE_MS * 2)
    // fresh enough to release the like, but not the bookmark
    const post = postView()
    stampFetchedAt(post, now + APPVIEW_LAG_GRACE_MS + 1_000)

    const outer = renderHook(() => usePostShadow(post), {wrapper})
    const merged = outer.result.current
    if (merged === POST_TOMBSTONE) throw new Error('unexpected tombstone')
    expect(merged.viewer?.bookmarked).toBe(true)

    // e.g. a parent passing its shadowed post down to a child
    const inner = renderHook(() => usePostShadow(merged), {wrapper})
    expect(liked(inner.result.current)).toEqual({
      like: undefined,
      likeCount: 3,
    })
  })

  it('does not leak between accounts', () => {
    const a = setup()
    const b = setup()
    updatePostShadow(a.queryClient, URI, {likeUri: LIKE})
    const {result} = renderHook(() => usePostShadow(postView()), {
      wrapper: b.wrapper,
    })
    expect(liked(result.current)).toEqual({like: undefined, likeCount: 3})
  })
})
