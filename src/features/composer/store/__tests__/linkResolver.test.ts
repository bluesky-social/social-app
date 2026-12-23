import {describe, expect, jest, test} from '@jest/globals'

jest.mock('#/lib/api/resolve')

import {
  EmbeddingDisabledError,
  type LinkResolvers,
  PostNotFoundError,
  type ResolvedLink,
  type resolveLink,
} from '#/lib/api/resolve'
import {deferred} from '#/features/composer/__tests__/testUtils'
import {createLinkResolver} from '#/features/composer/store/linkResolver'

const resolvers = {} as LinkResolvers
const link = {
  type: 'external',
  uri: 'https://example.com',
  title: 'Example',
  description: '',
  thumb: undefined,
} as unknown as ResolvedLink

/** A post (author) or feed (creator) record whose owner has `viewer` state. */
function recordLink({
  kind,
  viewer,
}: {
  kind: 'post' | 'feed'
  viewer: object
}): ResolvedLink {
  const owner = {did: 'did:plc:owner', handle: 'owner.test', viewer}
  return {
    type: 'record',
    kind,
    record: {uri: `at://did:plc:owner/${kind}/1`, cid: 'cid'},
    view: kind === 'post' ? {author: owner} : {creator: owner},
  } as unknown as ResolvedLink
}

function setup() {
  const attempts: ReturnType<typeof deferred<ResolvedLink>>[] = []
  const mockResolve = jest.fn<typeof resolveLink>(() => {
    const attempt = deferred<ResolvedLink>()
    attempts.push(attempt)
    return attempt.promise
  })
  const releaseThumbnail = jest.fn<(thumb: {path: string}) => void>()
  const resolver = createLinkResolver({
    resolvers,
    resolve: mockResolve,
    releaseThumbnail,
  })
  return {attempts, mockResolve, releaseThumbnail, resolver}
}

/** An external link card whose thumbnail is a local file. */
function linkWithThumbnail({path}: {path: string}): ResolvedLink {
  return {...link, thumb: {source: {path}}} as unknown as ResolvedLink
}

describe('createLinkResolver', () => {
  test('resolves a link and passes the clients and URI through', async () => {
    const {attempts, mockResolve, resolver} = setup()
    const result = resolver.resolve({
      key: 'a',
      uri: 'https://example.com',
    }).result
    attempts[0].resolve(link)
    expect(await result).toEqual({ok: true, link})
    expect(mockResolve).toHaveBeenCalledWith(resolvers, 'https://example.com')
  })

  test('embedding-disabled is a permanent failure', async () => {
    const {attempts, resolver} = setup()
    const result = resolver.resolve({key: 'a', uri: 'x'}).result
    const cause = new EmbeddingDisabledError()
    attempts[0].reject(cause)
    expect(await result).toEqual({
      ok: false,
      code: 'embedding-disabled',
      retryable: false,
      cause,
    })
  })

  test('a post the appview omits, as it does for blocks, is a permanent failure', async () => {
    const {attempts, resolver} = setup()
    const result = resolver.resolve({key: 'a', uri: 'x'}).result
    const cause = new PostNotFoundError()
    attempts[0].reject(cause)
    expect(await result).toEqual({
      ok: false,
      code: 'post-not-found',
      retryable: false,
      cause,
    })
  })

  const blocks = [
    {blocking: 'at://did:plc:viewer/app.bsky.graph.block/1'},
    {blockedBy: true},
    {blockingByList: {uri: 'at://did:plc:viewer/app.bsky.graph.list/1'}},
  ]

  test.each(blocks)(
    'a post by a blocked author is a permanent failure: %o',
    async viewer => {
      const {attempts, resolver} = setup()
      const result = resolver.resolve({key: 'a', uri: 'x'}).result
      attempts[0].resolve(recordLink({kind: 'post', viewer}))
      expect(await result).toMatchObject({
        ok: false,
        code: 'quote-author-blocked',
        retryable: false,
      })
    },
  )

  test('an unblocked post and a feed by a blocked creator still resolve', async () => {
    const {attempts, resolver} = setup()
    const post = recordLink({kind: 'post', viewer: {blockedBy: false}})
    const feed = recordLink({kind: 'feed', viewer: {blocking: 'at://x'}})
    const postResult = resolver.resolve({key: 'a', uri: 'x'}).result
    const feedResult = resolver.resolve({key: 'b', uri: 'y'}).result
    attempts[0].resolve(post)
    attempts[1].resolve(feed)
    expect(await postResult).toEqual({ok: true, link: post})
    expect(await feedResult).toEqual({ok: true, link: feed})
  })

  test('any other rejection is a retryable unknown failure', async () => {
    const {attempts, resolver} = setup()
    const result = resolver.resolve({key: 'a', uri: 'x'}).result
    const cause = new Error('network')
    attempts[0].reject(cause)
    expect(await result).toEqual({
      ok: false,
      code: 'unknown',
      retryable: true,
      cause,
    })
  })

  test('a synchronous throw becomes a failure instead of rejecting', async () => {
    const cause = new Error('sync')
    const resolver = createLinkResolver({
      resolvers,
      resolve: () => {
        throw cause
      },
    })
    expect(await resolver.resolve({key: 'a', uri: 'x'}).result).toEqual({
      ok: false,
      code: 'unknown',
      retryable: true,
      cause,
    })
  })

  test('a synchronous throw can still be cancelled or superseded after resolve returns', async () => {
    const resolver = createLinkResolver({
      resolvers,
      resolve: () => {
        throw new Error('sync')
      },
    })
    const cancelled = resolver.resolve({key: 'a', uri: 'x'}).result
    resolver.cancel({key: 'a'})
    expect(await cancelled).toBeUndefined()
    const superseded = resolver.resolve({key: 'b', uri: 'x'}).result
    const latest = resolver.resolve({key: 'b', uri: 'y'}).result
    expect(await superseded).toBeUndefined()
    expect(await latest).toMatchObject({ok: false})
  })

  test('a superseded request resolves to undefined even if it settles last', async () => {
    const {attempts, resolver} = setup()
    const first = resolver.resolve({key: 'a', uri: 'one'}).result
    const second = resolver.resolve({key: 'a', uri: 'two'}).result
    attempts[1].resolve(link)
    expect(await second).toEqual({ok: true, link})
    attempts[0].reject(new Error('late'))
    expect(await first).toBeUndefined()
  })

  test('a superseded request is dropped when it settles first', async () => {
    const {attempts, resolver} = setup()
    const first = resolver.resolve({key: 'a', uri: 'one'}).result
    const second = resolver.resolve({key: 'a', uri: 'two'}).result
    attempts[0].resolve(link)
    expect(await first).toBeUndefined()
    attempts[1].resolve(link)
    expect(await second).toEqual({ok: true, link})
  })

  test('a settled request stays current until superseded, cancelled, or destroyed', async () => {
    const {attempts, resolver} = setup()
    const first = resolver.resolve({key: 'a', uri: 'same'})
    attempts[0].resolve(link)
    expect(await first.result).toEqual({ok: true, link})
    expect(first.isCurrent()).toBe(true)
    /* A newer request for the same URI still supersedes it. */
    const second = resolver.resolve({key: 'a', uri: 'same'})
    expect(first.isCurrent()).toBe(false)
    expect(second.isCurrent()).toBe(true)
    resolver.cancel({key: 'a'})
    expect(second.isCurrent()).toBe(false)
    const third = resolver.resolve({key: 'a', uri: 'same'})
    resolver.destroy()
    expect(third.isCurrent()).toBe(false)
    expect(resolver.resolve({key: 'a', uri: 'same'}).isCurrent()).toBe(false)
  })

  test('cancel drops the in-flight request, success or failure', async () => {
    const {attempts, resolver} = setup()
    const ok = resolver.resolve({key: 'a', uri: 'one'}).result
    const failed = resolver.resolve({key: 'b', uri: 'two'}).result
    resolver.cancel({key: 'a'})
    resolver.cancel({key: 'b'})
    resolver.cancel({key: 'never-requested'})
    attempts[0].resolve(link)
    attempts[1].reject(new Error('late'))
    expect(await ok).toBeUndefined()
    expect(await failed).toBeUndefined()
  })

  test('a request made after cancel is unaffected', async () => {
    const {attempts, resolver} = setup()
    const first = resolver.resolve({key: 'a', uri: 'one'}).result
    resolver.cancel({key: 'a'})
    const second = resolver.resolve({key: 'a', uri: 'two'}).result
    attempts[0].resolve(link)
    attempts[1].resolve(link)
    expect(await first).toBeUndefined()
    expect(await second).toEqual({ok: true, link})
  })

  test('destroy drops in-flight work and ignores later requests; it is idempotent', async () => {
    const {attempts, mockResolve, resolver} = setup()
    const inFlight = resolver.resolve({key: 'a', uri: 'one'}).result
    resolver.destroy()
    resolver.destroy()
    attempts[0].resolve(link)
    expect(await inFlight).toBeUndefined()
    expect(
      await resolver.resolve({key: 'a', uri: 'two'}).result,
    ).toBeUndefined()
    expect(mockResolve).toHaveBeenCalledTimes(1)
  })

  test('releases a superseded thumbnail at once and accepted ones on destroy', async () => {
    const {attempts, releaseThumbnail, resolver} = setup()
    const superseded = resolver.resolve({key: 'a', uri: 'one'}).result
    const accepted = resolver.resolve({key: 'a', uri: 'two'}).result
    attempts[1].resolve(linkWithThumbnail({path: 'file:///accepted.jpg'}))
    await accepted
    attempts[0].resolve(linkWithThumbnail({path: 'file:///superseded.jpg'}))
    expect(await superseded).toBeUndefined()
    expect(releaseThumbnail.mock.calls).toEqual([
      [{path: 'file:///superseded.jpg'}],
    ])

    resolver.destroy()
    resolver.destroy()
    expect(releaseThumbnail.mock.calls).toEqual([
      [{path: 'file:///superseded.jpg'}],
      [{path: 'file:///accepted.jpg'}],
    ])
  })

  test('keys are independent', async () => {
    const {attempts, resolver} = setup()
    const a = resolver.resolve({key: 'record:p1', uri: 'one'}).result
    const b = resolver.resolve({key: 'media:p1', uri: 'two'}).result
    const c = resolver.resolve({key: 'record:p2', uri: 'three'}).result
    resolver.cancel({key: 'record:p2'})
    attempts[2].resolve(link)
    attempts[1].resolve(link)
    attempts[0].resolve(link)
    expect(await a).toEqual({ok: true, link})
    expect(await b).toEqual({ok: true, link})
    expect(await c).toBeUndefined()
  })
})
