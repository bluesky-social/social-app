import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals'

/* Avoid loading the UI module chain through the real link resolver. */
jest.mock('#/lib/api/resolve')

import {
  EmbeddingDisabledError,
  type LinkResolvers,
  type ResolvedLink,
  type resolveLink,
} from '#/lib/api/resolve'
import {
  createTestStore,
  deferred,
  manualUploadWorkers,
  rootPostId,
} from '#/components/ComposerV2/__tests__/testUtils'
import {type ComposerOnError} from '#/components/ComposerV2/errorReporting'
import {type createThreadStore} from '#/components/ComposerV2/store'
import {classifyLinkTarget} from '#/components/ComposerV2/store/classifyLinkTarget'
import {
  type AddMediaInput,
  type ThreadStoreInitialState,
} from '#/components/ComposerV2/store/types'
import {type Gif} from '#/features/gifPicker/types'
import {type app} from '#/lexicons'

const POST_URL = 'https://bsky.app/profile/test.bsky.social/post/abc'
const FEED_URL = 'https://bsky.app/profile/test.bsky.social/feed/abc'
const LIST_URL = 'https://bsky.app/profile/test.bsky.social/lists/abc'
const STARTER_PACK_URL = 'https://bsky.app/starter-pack/test.bsky.social/abc'
const EXTERNAL_URL = 'https://example.com'
const INVITE_URL = 'https://bsky.app/chat/abc1234'

const postLink: Extract<ResolvedLink, {type: 'record'; kind: 'post'}> = {
  type: 'record',
  kind: 'post',
  record: {uri: 'at://did:plc:example/app.bsky.feed.post/abc', cid: 'cp'},
  view: {
    uri: 'at://did:plc:example/app.bsky.feed.post/abc',
    cid: 'cp',
  } as unknown as app.bsky.feed.defs.PostView,
}
const feedLink: Extract<ResolvedLink, {type: 'record'; kind: 'feed'}> = {
  type: 'record',
  kind: 'feed',
  record: {uri: 'at://did:plc:example/app.bsky.feed.generator/abc', cid: 'cf'},
  view: {
    uri: 'at://did:plc:example/app.bsky.feed.generator/abc',
    cid: 'cf',
  } as unknown as app.bsky.feed.defs.GeneratorView,
}
const listLink: Extract<ResolvedLink, {type: 'record'; kind: 'list'}> = {
  type: 'record',
  kind: 'list',
  record: {uri: 'at://did:plc:example/app.bsky.graph.list/abc', cid: 'cl'},
  view: {
    uri: 'at://did:plc:example/app.bsky.graph.list/abc',
    cid: 'cl',
  } as unknown as app.bsky.graph.defs.ListView,
}
const starterPackLink: Extract<
  ResolvedLink,
  {type: 'record'; kind: 'starter-pack'}
> = {
  type: 'record',
  kind: 'starter-pack',
  record: {
    uri: 'at://did:plc:example/app.bsky.graph.starterpack/abc',
    cid: 'cs',
  },
  view: {
    uri: 'at://did:plc:example/app.bsky.graph.starterpack/abc',
    cid: 'cs',
  } as unknown as app.bsky.graph.defs.StarterPackView,
}
const externalLink: Extract<ResolvedLink, {type: 'external'}> = {
  type: 'external',
  uri: EXTERNAL_URL,
  title: 'Example',
  description: 'A description',
  thumb: undefined,
  associatedRefs: [postLink.record],
}
const chatInviteLink: Extract<ResolvedLink, {type: 'chat-invite'}> = {
  type: 'chat-invite',
  uri: INVITE_URL,
  code: 'abc1234',
  view: undefined,
}
const records = [
  {uri: POST_URL, link: postLink},
  {uri: FEED_URL, link: feedLink},
  {uri: LIST_URL, link: listLink},
  {uri: STARTER_PACK_URL, link: starterPackLink},
]
const cards = [
  {uri: EXTERNAL_URL, link: externalLink},
  {uri: INVITE_URL, link: chatInviteLink},
]
const uploads: AddMediaInput[] = [
  {kind: 'image', uri: 'file:///a.jpg', width: 10, height: 10},
  {
    kind: 'video',
    uri: 'file:///a.mp4',
    width: 10,
    height: 10,
    mimeType: 'video/mp4',
  },
  {kind: 'gif', gif: {url: 'https://example.com/g.gif'} as Gif},
]
const slots = [
  {slot: 'record' as const, uri: POST_URL, link: postLink},
  {slot: 'media' as const, uri: EXTERNAL_URL, link: externalLink},
]
const resolvers = {} as LinkResolvers
let mockResolveLink: jest.Mock<typeof resolveLink>

beforeEach(() => {
  jest.useFakeTimers()
  mockResolveLink = jest.fn<typeof resolveLink>()
})
afterEach(() => {
  jest.clearAllTimers()
  jest.useRealTimers()
})

function makeStore({
  initialState,
  onError,
}: {
  initialState?: ThreadStoreInitialState
  onError?: ComposerOnError
} = {}) {
  return createTestStore({
    initialState,
    onError,
    resolvers,
    __resolveLink: mockResolveLink,
    /* Uploads never progress, so a full flush only settles link work. */
    __uploadWorkers: manualUploadWorkers().workers,
  })
}

/**
 * Settles pending link work. Fake timers are active here, so the shared
 * macrotask `flush()` would never fire.
 */
function flushLinks() {
  return jest.advanceTimersByTimeAsync(0)
}

function removeSlot(
  store: ReturnType<typeof createThreadStore>,
  postId: string,
  slot: 'record' | 'media',
) {
  if (slot === 'record') store.actions.removeRecordAttachment(postId)
  else store.actions.removeMediaAttachment(postId)
}

function attachPostRecord(
  store: ReturnType<typeof createThreadStore>,
  postId: string,
) {
  store.actions.setRecordAttachment(postId, {
    kind: 'post',
    record: postLink.record,
    view: postLink.view,
  })
}

describe('record and media routing', () => {
  test.each(records)(
    '$link.kind reserves and resolves the record slot',
    async ({uri, link}) => {
      const d = deferred<ResolvedLink>()
      mockResolveLink.mockReturnValue(d.promise)
      const store = makeStore()
      const root = rootPostId(store)
      store.actions.addLink(root, uri)
      expect(mockResolveLink).toHaveBeenCalledWith(resolvers, uri)
      expect(store.getState().posts[root].attachments).toEqual({
        record: {state: 'pending', uri},
        media: undefined,
      })
      expect(store.getState().posts[root].imageSelectionsRemaining).toBe(10)
      expect(
        store.actions.addMedia(root, [uploads[0]])?.addedMediaIds,
      ).toHaveLength(1)
      d.resolve(link)
      await d.promise
      await flushLinks()
      expect(store.getState().posts[root].attachments.record).toEqual({
        state: 'resolved',
        kind: link.kind,
        record: link.record,
        view: link.view,
      })
    },
  )

  test('legacy starter-pack URLs also target the record slot', () => {
    expect(
      classifyLinkTarget({uri: 'https://bsky.app/start/test.bsky.social/abc'}),
    ).toBe('record')
  })

  test.each(cards)(
    '$link.type reserves and resolves the media slot',
    async ({uri, link}) => {
      mockResolveLink.mockResolvedValue(link)
      const store = makeStore()
      const root = rootPostId(store)
      store.actions.addLink(root, uri)
      expect(store.getState().posts[root].attachments.media).toEqual({
        state: 'pending',
        uri,
      })
      expect(store.getState().posts[root].imageSelectionsRemaining).toBe(0)
      await flushLinks()
      const {type: kind, ...value} = link
      expect(store.getState().posts[root].attachments.media).toEqual({
        state: 'resolved',
        kind,
        ...value,
      })
      expect(store.getState().posts[root].attachments.record).toBeUndefined()
    },
  )

  test('resolves concurrent record and media candidates independently', async () => {
    const recordPending = deferred<ResolvedLink>()
    const mediaPending = deferred<ResolvedLink>()
    mockResolveLink
      .mockReturnValueOnce(recordPending.promise)
      .mockReturnValueOnce(mediaPending.promise)
    const store = makeStore()
    const root = rootPostId(store)

    store.actions.addLink(root, POST_URL)
    store.actions.addLink(root, EXTERNAL_URL)
    expect(store.getState().posts[root].attachments).toEqual({
      record: {state: 'pending', uri: POST_URL},
      media: {state: 'pending', uri: EXTERNAL_URL},
    })
    expect(store.getState().posts[root].imageSelectionsRemaining).toBe(0)

    mediaPending.resolve(externalLink)
    await mediaPending.promise
    await flushLinks()
    expect(store.getState().posts[root].attachments.record).toEqual({
      state: 'pending',
      uri: POST_URL,
    })
    expect(store.getState().posts[root].attachments.media).toMatchObject({
      state: 'resolved',
      kind: 'external',
    })

    recordPending.resolve(postLink)
    await recordPending.promise
    await flushLinks()
    expect(store.getState().posts[root].attachments.record).toMatchObject({
      state: 'resolved',
      kind: 'post',
    })
  })
})

// Record kind doesn't affect coexistence; per-kind routing is covered above.
describe.each([records[0]])('$link.kind coexists with media', ({uri, link}) => {
  test.each(uploads)('$kind before and after the record', async input => {
    for (const recordFirst of [false, true]) {
      mockResolveLink.mockResolvedValue(link)
      const store = makeStore()
      const root = rootPostId(store)
      if (recordFirst) {
        store.actions.addLink(root, uri)
        await flushLinks()
      }
      expect(store.actions.addMedia(root, [input])?.addedMediaIds).toHaveLength(
        1,
      )
      if (!recordFirst) store.actions.addLink(root, uri)
      await flushLinks()
      const {record, media} = store.getState().posts[root].attachments
      expect(record).toMatchObject({state: 'resolved', kind: link.kind})
      expect(media).toMatchObject({
        state: 'resolved',
        kind: input.kind === 'image' ? 'images' : input.kind,
      })
      jest.runAllTimers()
      expect(store.getState().posts[root].attachments.record).toBe(record)
      store.actions.removeRecordAttachment(root)
      expect(store.getState().posts[root].attachments.media).toBeDefined()
      store.destroy()
    }
  })

  test.each(cards)('$link.type before and after the record', async card => {
    for (const recordFirst of [false, true]) {
      mockResolveLink.mockImplementation((_clients, url) =>
        Promise.resolve(url === uri ? link : card.link),
      )
      const store = makeStore()
      const root = rootPostId(store)
      const uris = recordFirst ? [uri, card.uri] : [card.uri, uri]
      for (const url of uris) {
        store.actions.addLink(root, url)
        await flushLinks()
      }
      const {record, media} = store.getState().posts[root].attachments
      expect(record).toMatchObject({state: 'resolved', kind: link.kind})
      expect(media).toMatchObject({state: 'resolved', kind: card.link.type})
      store.actions.removeMediaAttachment(root)
      expect(store.getState().posts[root].attachments.record).toBe(record)
    }
  })
})

describe('slot collisions', () => {
  // The rule doesn't depend on which record kind settled first.
  test.each([records[0]])(
    '$link.kind excludes every other settled record candidate',
    async ({uri, link}) => {
      mockResolveLink.mockResolvedValue(link)
      const store = makeStore()
      const root = rootPostId(store)
      store.actions.addLink(root, uri)
      await flushLinks()
      const before = store.getState()
      for (const candidate of records)
        store.actions.addLink(root, candidate.uri)
      expect(store.getState()).toBe(before)
      expect(mockResolveLink).toHaveBeenCalledTimes(1)
    },
  )

  test.each(cards)(
    '$link.type excludes uploaded media and other cards',
    async ({uri, link}) => {
      mockResolveLink.mockResolvedValue(link)
      const store = makeStore()
      const root = rootPostId(store)
      store.actions.addLink(root, uri)
      await flushLinks()
      const before = store.getState()
      for (const input of uploads)
        expect(store.actions.addMedia(root, [input])).toEqual({
          addedMediaIds: [],
        })
      for (const card of cards) store.actions.addLink(root, card.uri)
      expect(store.getState()).toBe(before)
      expect(mockResolveLink).toHaveBeenCalledTimes(1)
    },
  )

  test.each(uploads)('$kind excludes both external card kinds', input => {
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addMedia(root, [input])
    const before = store.getState()
    for (const card of cards) store.actions.addLink(root, card.uri)
    expect(store.getState()).toBe(before)
    expect(mockResolveLink).not.toHaveBeenCalled()
  })
})

describe.each(slots)('$slot resolution lifecycle', ({slot, uri, link}) => {
  test('retryable failure reserves the slot and retryAttachment re-resolves it', async () => {
    mockResolveLink
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(link)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, uri)
    await flushLinks()
    const failed = store.getState().posts[root].attachments[slot]
    if (failed?.state !== 'failed') throw new Error('expected failed')
    expect(failed.code).toBe('unknown')
    expect(failed.retryable).toBe(true)
    expect(store.getState().posts[root].imageSelectionsRemaining).toBe(
      slot === 'media' ? 0 : 10,
    )
    if (slot === 'media')
      expect(store.actions.addMedia(root, [uploads[0]])).toEqual({
        addedMediaIds: [],
      })
    const dirtyBefore = store.getState().isDirty
    store.actions.retryAttachment(root, slot)
    expect(store.getState().posts[root].attachments[slot]).toMatchObject({
      state: 'pending',
      uri,
    })
    expect(store.getState().isDirty).toBe(dirtyBefore)
    expect(mockResolveLink).toHaveBeenLastCalledWith(expect.anything(), uri)
    await flushLinks()
    expect(store.getState().posts[root].attachments[slot]?.state).toBe(
      'resolved',
    )
  })

  test('new pending candidates supersede old successes and failures', async () => {
    for (const oldFails of [false, true]) {
      const first = deferred<ResolvedLink>()
      const second = deferred<ResolvedLink>()
      mockResolveLink
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise)
      const store = makeStore()
      const root = rootPostId(store)
      store.actions.addLink(root, uri)
      store.actions.addLink(root, `${uri}?new`)
      second.resolve(link)
      await second.promise
      await flushLinks()
      const before = store.getState()
      if (oldFails) first.reject(new Error('old failure'))
      else first.resolve(link)
      await first.promise.catch(() => {})
      await flushLinks()
      expect(store.getState()).toBe(before)
    }
  })

  test('a same-URI request made after the old one settles wins', async () => {
    const first = deferred<ResolvedLink>()
    const second = deferred<ResolvedLink>()
    mockResolveLink
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, uri)
    /*
     * Registered after the resolver's own handler, so this runs after the
     * old request settles but before the store applies its result.
     */
    const reAdd = () => {
      removeSlot(store, root, slot)
      store.actions.addLink(root, uri)
    }
    void first.promise.then(reAdd, reAdd)
    first.reject(new Error('old failure'))
    await flushLinks()
    expect(store.getState().posts[root].attachments[slot]).toEqual({
      state: 'pending',
      uri,
    })
    second.resolve(link)
    await flushLinks()
    expect(store.getState().posts[root].attachments[slot]).toMatchObject({
      state: 'resolved',
      kind: slot === 'record' ? link.kind : link.type,
    })
  })

  test('retryAttachment ignores a slot superseded by a newer candidate', async () => {
    mockResolveLink
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(link)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, uri)
    await flushLinks()

    store.actions.addLink(root, `${uri}?new`)
    expect(mockResolveLink).toHaveBeenCalledTimes(2)
    store.actions.retryAttachment(root, slot)
    expect(mockResolveLink).toHaveBeenCalledTimes(2)
    await flushLinks()
    expect(store.getState().posts[root].attachments[slot]).toMatchObject({
      state: 'resolved',
      kind: slot === 'record' ? link.kind : link.type,
    })
  })

  test('a late result from a retried attempt cannot replace a newer candidate', async () => {
    const retried = deferred<ResolvedLink>()
    const newer = deferred<ResolvedLink>()
    mockResolveLink
      .mockRejectedValueOnce(new Error('network down'))
      .mockReturnValueOnce(retried.promise)
      .mockReturnValueOnce(newer.promise)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, uri)
    await flushLinks()
    store.actions.retryAttachment(root, slot)
    store.actions.addLink(root, `${uri}?new`)
    retried.resolve(link)
    await retried.promise
    await flushLinks()
    expect(store.getState().posts[root].attachments[slot]).toEqual({
      state: 'pending',
      uri: `${uri}?new`,
    })
  })

  test('retryAttachment does nothing unless the slot is failed', async () => {
    const d = deferred<ResolvedLink>()
    mockResolveLink.mockReturnValue(d.promise)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.retryAttachment(root, slot)
    store.actions.addLink(root, uri)
    store.actions.retryAttachment(root, slot)
    expect(mockResolveLink).toHaveBeenCalledTimes(1)
    d.resolve(link)
    await d.promise
    await flushLinks()
    const resolved = store.getState()
    store.actions.retryAttachment(root, slot)
    expect(store.getState()).toBe(resolved)
    expect(mockResolveLink).toHaveBeenCalledTimes(1)
  })

  test('removal prevents a stale response from reviving the attachment', async () => {
    const d = deferred<ResolvedLink>()
    mockResolveLink.mockReturnValue(d.promise)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, uri)
    removeSlot(store, root, slot)
    const before = store.getState()
    d.resolve(link)
    await d.promise
    await flushLinks()
    expect(store.getState()).toBe(before)
    expect(before.posts[root].attachments[slot]).toBeUndefined()
  })

  /*
   * The callback is queued after the resolver's own continuation but before
   * the store's, so it runs after the resolver settled and before the store
   * applies the result.
   */
  async function settleThenRunBeforeApply(
    first: ReturnType<typeof deferred<ResolvedLink>>,
    action: () => void,
  ) {
    first.resolve(link)
    void Promise.resolve().then(action)
    await flushLinks()
  }

  test('a removal between resolver settle and store apply is not undone', async () => {
    const first = deferred<ResolvedLink>()
    mockResolveLink.mockReturnValue(first.promise)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, uri)
    await settleThenRunBeforeApply(first, () => removeSlot(store, root, slot))
    expect(store.getState().posts[root].attachments[slot]).toBeUndefined()
  })

  test('a replacement between resolver settle and store apply is not overwritten', async () => {
    const otherUri = slot === 'record' ? FEED_URL : INVITE_URL
    const otherLink = slot === 'record' ? feedLink : chatInviteLink
    const first = deferred<ResolvedLink>()
    const second = deferred<ResolvedLink>()
    mockResolveLink
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, uri)
    await settleThenRunBeforeApply(first, () =>
      store.actions.addLink(root, otherUri),
    )
    expect(store.getState().posts[root].attachments[slot]).toEqual({
      state: 'pending',
      uri: otherUri,
    })
    second.resolve(otherLink)
    await flushLinks()
    expect(store.getState().posts[root].attachments[slot]).toMatchObject({
      state: 'resolved',
      kind: slot === 'record' ? 'feed' : 'chat-invite',
    })
  })

  test('removing the other slot does not cancel this resolution', async () => {
    mockResolveLink.mockImplementation((_clients, url) =>
      Promise.resolve(url === POST_URL ? postLink : externalLink),
    )
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, POST_URL)
    store.actions.addLink(root, EXTERNAL_URL)
    removeSlot(store, root, slot === 'record' ? 'media' : 'record')
    await flushLinks()
    expect(store.getState().posts[root].attachments[slot]?.state).toBe(
      'resolved',
    )
  })

  test('retryAttachment cannot restore a removed attachment', async () => {
    mockResolveLink.mockRejectedValue(new Error('network down'))
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, uri)
    await flushLinks()
    removeSlot(store, root, slot)
    const before = store.getState()
    store.actions.retryAttachment(root, slot)
    expect(store.getState()).toBe(before)
    expect(mockResolveLink).toHaveBeenCalledTimes(1)
  })

  test('a mismatched result fails permanently in its original slot without overwriting the other', async () => {
    mockResolveLink.mockResolvedValue(
      slot === 'record' ? externalLink : feedLink,
    )
    const store = makeStore()
    const root = rootPostId(store)
    if (slot === 'record') store.actions.addMedia(root, [uploads[0]])
    else attachPostRecord(store, root)
    const other = slot === 'record' ? 'media' : 'record'
    const previous = store.getState().posts[root].attachments[other]
    store.actions.addLink(root, uri)
    await flushLinks()
    expect(store.getState().posts[root].attachments[slot]).toMatchObject({
      state: 'failed',
      retryable: false,
    })
    expect(store.getState().posts[root].attachments[other]).toBe(previous)
  })

  test('post removal and destroy discard pending responses', async () => {
    for (const destroy of [false, true]) {
      const d = deferred<ResolvedLink>()
      mockResolveLink.mockReturnValue(d.promise)
      const store = makeStore()
      const postId = store.actions.addPost(
        'after',
        rootPostId(store),
      )!.addedPostId
      store.actions.addLink(postId, uri)
      if (destroy) store.destroy()
      else store.actions.removePost(postId)
      const before = store.getState()
      d.resolve(link)
      await d.promise
      await flushLinks()
      expect(store.getState()).toBe(before)
    }
  })
})

describe('short links', () => {
  const SHORT_URL = 'https://go.bsky.app/abc123'

  function addShortLink({result}: {result: ResolvedLink | Error}) {
    mockResolveLink.mockImplementation((_resolvers, url) => {
      if (url !== SHORT_URL) return new Promise<ResolvedLink>(() => {})
      return result instanceof Error
        ? Promise.reject(result)
        : Promise.resolve(result)
    })
  }

  test('waits as the pending link without reserving either slot', async () => {
    addShortLink({result: externalLink})
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, SHORT_URL)
    expect(classifyLinkTarget({uri: SHORT_URL})).toBe('pending-link')
    let post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBe(SHORT_URL)
    expect(post.attachments).toEqual({record: undefined, media: undefined})
    expect(post.imageSelectionsRemaining).toBe(10)
    await flushLinks()
    post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments).toMatchObject({
      record: undefined,
      media: {state: 'resolved', kind: 'external'},
    })
  })

  test('a record lands in the record slot while media is attached', async () => {
    addShortLink({result: starterPackLink})
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addMedia(root, [uploads[0]])
    store.actions.addLink(root, SHORT_URL)
    await flushLinks()
    const post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments.record).toEqual({
      state: 'resolved',
      kind: 'starter-pack',
      record: starterPackLink.record,
      view: starterPackLink.view,
    })
    expect(post.attachments.media).toMatchObject({
      state: 'resolved',
      kind: 'images',
    })
  })

  test('a card is dropped when media was attached while it resolved', async () => {
    const pending = deferred<ResolvedLink>()
    mockResolveLink.mockReturnValue(pending.promise)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, SHORT_URL)
    expect(
      store.actions.addMedia(root, [uploads[0]])?.addedMediaIds,
    ).toHaveLength(1)
    const media = store.getState().posts[root].attachments.media
    pending.resolve(externalLink)
    await pending.promise
    await flushLinks()
    const post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments.media).toBe(media)
  })

  test('a card yields to a pending media candidate, which still lands', async () => {
    const pendingCard = deferred<ResolvedLink>()
    mockResolveLink.mockImplementation((_resolvers, url) =>
      url === SHORT_URL ? Promise.resolve(externalLink) : pendingCard.promise,
    )
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, INVITE_URL)
    store.actions.addLink(root, SHORT_URL)
    await flushLinks()
    let post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments.media).toEqual({state: 'pending', uri: INVITE_URL})
    pendingCard.resolve(chatInviteLink)
    await pendingCard.promise
    await flushLinks()
    post = store.getState().posts[root]
    expect(post.attachments.media).toMatchObject({
      state: 'resolved',
      kind: 'chat-invite',
    })
  })

  test('a record lands in an empty record slot', async () => {
    addShortLink({result: starterPackLink})
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, SHORT_URL)
    await flushLinks()
    const post = store.getState().posts[root]
    expect(post.attachments).toEqual({
      record: {
        state: 'resolved',
        kind: 'starter-pack',
        record: starterPackLink.record,
        view: starterPackLink.view,
      },
      media: undefined,
    })
    expect(post.imageSelectionsRemaining).toBe(10)
  })

  test('a record yields to a pending record candidate, which still lands', async () => {
    const pendingPost = deferred<ResolvedLink>()
    mockResolveLink.mockImplementation((_resolvers, url) =>
      url === SHORT_URL ? Promise.resolve(feedLink) : pendingPost.promise,
    )
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, POST_URL)
    store.actions.addLink(root, SHORT_URL)
    await flushLinks()
    let post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments.record).toEqual({state: 'pending', uri: POST_URL})
    pendingPost.resolve(postLink)
    await pendingPost.promise
    await flushLinks()
    post = store.getState().posts[root]
    expect(post.attachments.record).toMatchObject({
      state: 'resolved',
      kind: 'post',
    })
  })

  test('a record-only failure yields to a pending record candidate', async () => {
    mockResolveLink.mockImplementation((_resolvers, url) =>
      url === SHORT_URL
        ? Promise.reject(new EmbeddingDisabledError())
        : new Promise<ResolvedLink>(() => {}),
    )
    const onError = jest.fn()
    const store = makeStore({onError})
    const root = rootPostId(store)
    store.actions.addLink(root, POST_URL)
    store.actions.addLink(root, SHORT_URL)
    await flushLinks()
    const post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments.record).toEqual({state: 'pending', uri: POST_URL})
    expect(onError).not.toHaveBeenCalled()
  })

  test('a record supersedes a failed record candidate', async () => {
    mockResolveLink.mockImplementation((_resolvers, url) =>
      url === SHORT_URL
        ? Promise.resolve(feedLink)
        : Promise.reject(new Error('network down')),
    )
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, POST_URL)
    await flushLinks()
    expect(store.getState().posts[root].attachments.record?.state).toBe(
      'failed',
    )
    store.actions.addLink(root, SHORT_URL)
    await flushLinks()
    expect(store.getState().posts[root].attachments).toMatchObject({
      record: {state: 'resolved', kind: 'feed'},
      media: undefined,
    })
  })

  test('a record is dropped when the record slot is already resolved', async () => {
    addShortLink({result: starterPackLink})
    const store = makeStore()
    const root = rootPostId(store)
    attachPostRecord(store, root)
    const record = store.getState().posts[root].attachments.record
    store.actions.addLink(root, SHORT_URL)
    await flushLinks()
    const post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments.record).toBe(record)
    expect(post.attachments.media).toBeUndefined()
  })

  test('is ignored when both slots are already resolved', () => {
    addShortLink({result: externalLink})
    const store = makeStore()
    const root = rootPostId(store)
    attachPostRecord(store, root)
    store.actions.addMedia(root, [uploads[0]])
    const before = store.getState()
    store.actions.addLink(root, SHORT_URL)
    expect(store.getState()).toBe(before)
    expect(mockResolveLink).not.toHaveBeenCalled()
  })

  test('a record-only failure lands in the record slot', async () => {
    addShortLink({result: new EmbeddingDisabledError()})
    const onError = jest.fn<ComposerOnError>()
    const store = makeStore({onError})
    const root = rootPostId(store)
    store.actions.addMedia(root, [uploads[0]])
    store.actions.addLink(root, SHORT_URL)
    await flushLinks()
    const post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments.record).toEqual({
      state: 'failed',
      uri: SHORT_URL,
      code: 'embedding-disabled',
      retryable: false,
    })
    expect(post.attachments.media).toMatchObject({kind: 'images'})
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({slot: 'record', code: 'embedding-disabled'}),
      expect.any(EmbeddingDisabledError),
    )
  })

  test('an unknown failure just clears the pending link', async () => {
    addShortLink({result: new Error('network down')})
    const onError = jest.fn<ComposerOnError>()
    const store = makeStore({onError})
    const root = rootPostId(store)
    store.actions.addLink(root, SHORT_URL)
    await flushLinks()
    const post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments).toEqual({record: undefined, media: undefined})
    expect(onError).not.toHaveBeenCalled()
  })

  test('a transport abort clears the pending link like any unknown failure', async () => {
    addShortLink({
      result: Object.assign(new Error('timed out'), {name: 'AbortError'}),
    })
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, SHORT_URL)
    await flushLinks()
    expect(store.getState().posts[root].pendingLinkUri).toBeUndefined()
  })

  test('a newer short link supersedes the pending link', async () => {
    const OTHER_SHORT_URL = 'https://go.bsky.app/def456'
    const first = deferred<ResolvedLink>()
    mockResolveLink.mockImplementation((_resolvers, url) =>
      url === SHORT_URL ? first.promise : Promise.resolve(feedLink),
    )
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, SHORT_URL)
    store.actions.addLink(root, OTHER_SHORT_URL)
    expect(store.getState().posts[root].pendingLinkUri).toBe(OTHER_SHORT_URL)
    await flushLinks()
    expect(store.getState().posts[root].attachments.record).toMatchObject({
      kind: 'feed',
    })
    const before = store.getState()
    first.resolve(externalLink)
    await first.promise
    await flushLinks()
    expect(store.getState()).toBe(before)
  })

  test('post removal and destroy discard the result', async () => {
    const pending = deferred<ResolvedLink>()
    mockResolveLink.mockReturnValue(pending.promise)
    const store = makeStore()
    const root = rootPostId(store)
    const second = store.actions.addPost('after', root)!.addedPostId
    store.actions.addLink(root, SHORT_URL)
    store.actions.addLink(second, SHORT_URL)
    store.actions.removePost(second)
    store.destroy()
    const before = store.getState()
    pending.resolve(externalLink)
    await pending.promise
    await flushLinks()
    expect(store.getState()).toBe(before)
  })

  test('a same-URI short link added after the old one settles wins', async () => {
    const first = deferred<ResolvedLink>()
    const second = deferred<ResolvedLink>()
    mockResolveLink
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, SHORT_URL)
    /* Runs between the old request settling and the store applying it. */
    const reAdd = () => store.actions.addLink(root, SHORT_URL)
    void first.promise.then(reAdd, reAdd)
    first.reject(new Error('old failure'))
    await flushLinks()
    expect(store.getState().posts[root].pendingLinkUri).toBe(SHORT_URL)
    second.resolve(feedLink)
    await flushLinks()
    const post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments.record).toMatchObject({
      state: 'resolved',
      kind: 'feed',
    })
  })

  test('resolves an initial pending link at construction', async () => {
    addShortLink({result: starterPackLink})
    const store = makeStore({
      initialState: {posts: [{text: SHORT_URL, pendingLinkUri: SHORT_URL}]},
    })
    const root = rootPostId(store)
    expect(store.getState().posts[root].pendingLinkUri).toBe(SHORT_URL)
    await flushLinks()
    const post = store.getState().posts[root]
    expect(post.pendingLinkUri).toBeUndefined()
    expect(post.attachments.record).toMatchObject({
      state: 'resolved',
      kind: 'starter-pack',
    })
  })

  test('a subscriber reacting to the landing keeps its own new candidate', async () => {
    const pendingPost = deferred<ResolvedLink>()
    mockResolveLink.mockImplementation((_resolvers, url) =>
      url === SHORT_URL ? Promise.resolve(feedLink) : pendingPost.promise,
    )
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, SHORT_URL)
    let reacted = false
    store.subscribe(() => {
      const record = store.getState().posts[root].attachments.record
      if (reacted || record?.state !== 'resolved') return
      reacted = true
      store.actions.removeRecordAttachment(root)
      store.actions.addLink(root, POST_URL)
    })
    await flushLinks()
    expect(reacted).toBe(true)
    expect(store.getState().posts[root].attachments.record).toEqual({
      state: 'pending',
      uri: POST_URL,
    })
    pendingPost.resolve(postLink)
    await pendingPost.promise
    await flushLinks()
    expect(store.getState().posts[root].attachments.record).toMatchObject({
      state: 'resolved',
      kind: 'post',
    })
  })
})

describe('transport aborts', () => {
  test.each(['record', 'media'] as const)(
    'fail the %s slot as retryable instead of leaving it pending',
    async slot => {
      mockResolveLink.mockRejectedValue(
        Object.assign(new Error('timed out'), {name: 'AbortError'}),
      )
      const onError = jest.fn<ComposerOnError>()
      const store = makeStore({onError})
      const root = rootPostId(store)
      const uri = slot === 'record' ? POST_URL : EXTERNAL_URL
      store.actions.addLink(root, uri)
      await flushLinks()
      expect(store.getState().posts[root].attachments[slot]).toEqual({
        state: 'failed',
        uri,
        code: 'unknown',
        retryable: true,
      })
      /* Reporting stays quiet for AbortError. */
      expect(onError).not.toHaveBeenCalled()
    },
  )
})

describe('direct record insertion', () => {
  test('replaces a pending record without disturbing media', async () => {
    const d = deferred<ResolvedLink>()
    mockResolveLink.mockReturnValue(d.promise)
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addMedia(root, [uploads[0]])
    const media = store.getState().posts[root].attachments.media
    store.actions.addLink(root, FEED_URL)
    attachPostRecord(store, root)
    const before = store.getState()
    expect(before.isDirty).toBe(true)
    expect(before.posts[root].attachments.record).toMatchObject({
      state: 'resolved',
      kind: 'post',
    })
    expect(before.posts[root].attachments.media).toBe(media)
    d.resolve(feedLink)
    await d.promise
    await flushLinks()
    expect(store.getState()).toBe(before)
  })

  test.each(records)('supports hydrated $link.kind and removal', ({link}) => {
    const store = makeStore()
    const root = rootPostId(store)
    const {type: _type, ...value} = link
    store.actions.setRecordAttachment(root, value)
    expect(store.getState().posts[root].attachments.record).toEqual({
      state: 'resolved',
      ...value,
    })
    store.actions.removeRecordAttachment(root)
    expect(store.getState().posts[root].attachments.record).toBeUndefined()
  })

  test('embedding-disabled is a non-retryable record failure', async () => {
    mockResolveLink.mockRejectedValue(new EmbeddingDisabledError())
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, POST_URL)
    await flushLinks()
    const failed = store.getState().posts[root].attachments.record
    expect(failed).toMatchObject({state: 'failed', code: 'embedding-disabled'})
    if (failed?.state !== 'failed') throw new Error('expected failed')
    expect(failed.retryable).toBe(false)
    const before = store.getState()
    store.actions.retryAttachment(root, 'record')
    expect(store.getState()).toBe(before)
    expect(mockResolveLink).toHaveBeenCalledTimes(1)
  })

  describe('blocked quotes', () => {
    const blockedPost = {
      ...postLink,
      view: {
        ...postLink.view,
        author: {viewer: {blocking: 'at://did:plc:viewer/block/1'}},
      } as unknown as app.bsky.feed.defs.PostView,
    }
    const {type: _type, ...blockedValue} = blockedPost
    const failed = {
      state: 'failed',
      uri: postLink.record.uri,
      code: 'quote-author-blocked',
      retryable: false,
    } as const
    const event = {
      source: 'link-resolution',
      code: 'quote-author-blocked',
      slot: 'record',
      kind: 'validation',
      recovery: 'edit',
    } as const

    test('a resolved URL fails without a retry and reports the code', async () => {
      mockResolveLink.mockResolvedValue(blockedPost)
      const onError = jest.fn<ComposerOnError>()
      const store = makeStore({onError})
      const root = rootPostId(store)
      store.actions.addLink(root, POST_URL)
      await flushLinks()
      expect(store.getState().posts[root].attachments.record).toEqual({
        ...failed,
        uri: POST_URL,
      })
      expect(onError).toHaveBeenCalledWith(
        {...event, postId: root},
        expect.any(Error),
      )
      const before = store.getState()
      store.actions.retryAttachment(root, 'record')
      expect(store.getState()).toBe(before)
    })

    test('an explicit initial view fails at initialization', () => {
      const onError = jest.fn<ComposerOnError>()
      const store = makeStore({
        initialState: {posts: [{attachments: {record: blockedValue}}]},
        onError,
      })
      const root = rootPostId(store)
      expect(store.getState().posts[root].attachments.record).toEqual(failed)
      expect(onError).toHaveBeenCalledWith({...event, postId: root}, undefined)
      expect(mockResolveLink).not.toHaveBeenCalled()
    })

    test('a directly attached view fails', () => {
      const onError = jest.fn<ComposerOnError>()
      const store = makeStore({onError})
      const root = rootPostId(store)
      store.actions.setRecordAttachment(root, blockedValue)
      expect(store.getState().posts[root].attachments.record).toEqual(failed)
      expect(onError).toHaveBeenCalledWith({...event, postId: root}, undefined)
    })
  })

  describe('quotes with quoting disabled', () => {
    const {type: _type, ...postValue} = postLink
    const disabledValue = {
      ...postValue,
      view: {
        ...postLink.view,
        viewer: {embeddingDisabled: true},
      } as unknown as app.bsky.feed.defs.PostView,
    }
    const failed = {
      state: 'failed',
      uri: postLink.record.uri,
      code: 'embedding-disabled',
      retryable: false,
    } as const
    const event = {
      source: 'link-resolution',
      code: 'embedding-disabled',
      slot: 'record',
      kind: 'validation',
      recovery: 'edit',
    } as const

    test('an explicit initial view fails at initialization', () => {
      const onError = jest.fn<ComposerOnError>()
      const store = makeStore({
        initialState: {posts: [{attachments: {record: disabledValue}}]},
        onError,
      })
      const root = rootPostId(store)
      expect(store.getState().posts[root].attachments.record).toEqual(failed)
      expect(onError).toHaveBeenCalledWith({...event, postId: root}, undefined)
      expect(mockResolveLink).not.toHaveBeenCalled()
    })

    test('a directly attached view fails', () => {
      const onError = jest.fn<ComposerOnError>()
      const store = makeStore({onError})
      const root = rootPostId(store)
      store.actions.setRecordAttachment(root, disabledValue)
      expect(store.getState().posts[root].attachments.record).toEqual(failed)
      expect(onError).toHaveBeenCalledWith({...event, postId: root}, undefined)
    })
  })

  test('retryAttachment does nothing after destroy', async () => {
    mockResolveLink.mockRejectedValue(new Error('network down'))
    const store = makeStore()
    const root = rootPostId(store)
    store.actions.addLink(root, POST_URL)
    await flushLinks()
    store.destroy()
    store.actions.retryAttachment(root, 'record')
    expect(mockResolveLink).toHaveBeenCalledTimes(1)
  })
})
