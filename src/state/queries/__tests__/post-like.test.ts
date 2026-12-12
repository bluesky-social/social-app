import {deleteLike, like} from '@bsky/sdk'
import {QueryClient} from '@tanstack/react-query'

import {getEntityStore} from '#/state/entities'
import {likePost, type PostActionContext, unlikePost} from '../post'

jest.mock('#/state/session', () => ({}))
jest.mock('#/analytics', () => ({}))
jest.mock('#/state/cache/thread-mutes', () => ({}))
jest.mock('../profile', () => ({findProfileQueryData: jest.fn()}))

const URI = 'at://did:plc:alice/app.bsky.feed.post/1'
const LIKE = 'at://did:plc:me/app.bsky.feed.like/1'

function setup() {
  const queryClient = new QueryClient()
  const call = jest.fn((method: unknown) =>
    Promise.resolve(method === like ? {uri: LIKE} : undefined),
  )
  /*
   * Each call site builds its own context, but they share the store, as two
   * rows (or a row and its recycled replacement) showing the same post do.
   */
  const ctx = (): PostActionContext =>
    ({
      queryClient,
      store: getEntityStore(queryClient),
      pdsClient: {call},
      ax: {metric: jest.fn()},
      currentAccount: undefined,
    }) as unknown as PostActionContext
  const post = {
    uri: URI,
    cid: 'bafy',
    author: {did: 'did:plc:alice', handle: 'alice.test'},
    record: {},
    indexedAt: '2026-12-12T00:00:00.000Z',
    viewer: {},
  } as const
  const likeUri = () =>
    getEntityStore(queryClient).posts.get(URI)?.value.likeUri
  return {ctx, post, call, likeUri}
}

describe('likePost / unlikePost', () => {
  it('writes the optimistic like, then the real uri', async () => {
    const {ctx, post, likeUri} = setup()
    const liked = likePost(ctx(), post, {logContext: 'FeedItem'})
    expect(likeUri()).toBe('pending')
    await expect(liked).resolves.toBe(LIKE)
    expect(likeUri()).toBe(LIKE)
  })

  it('queues an unlike from another call site behind the in-flight like', async () => {
    const {ctx, post, call, likeUri} = setup()
    const liked = likePost(ctx(), post, {logContext: 'FeedItem'})
    // the unliking row still has the server's view: not liked
    const unliked = unlikePost(ctx(), post, {logContext: 'Post'})

    await expect(liked).resolves.toBe(LIKE)
    await expect(unliked).resolves.toBeUndefined()
    // the like it just created is the one that gets deleted
    expect(call).toHaveBeenCalledWith(deleteLike, LIKE)
    expect(likeUri()).toBeUndefined()
  })
})
