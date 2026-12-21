import {describe, expect, jest, test} from '@jest/globals'

/* Avoid loading the UI module chain through the real link resolver. */
jest.mock('#/lib/api/resolve')

import {type ResolvedLink, type resolveLink} from '#/lib/api/resolve'
import {
  createTestStore,
  rootPostId,
} from '#/components/ComposerV2/__tests__/testUtils'
import {
  type PostgateEmbeddingRule,
  type ThreadgateAllowRule,
  type ThreadStoreInitialState,
  type UploadStatus,
} from '#/components/ComposerV2/store/types'
import {type UploadWorkerOverrides} from '#/components/ComposerV2/store/uploads/workers'

describe('addPost("after")', () => {
  test('inserts a new post immediately after the target and returns its id', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    expect(root).toBe('id-1')

    const result = store.actions.addPost('after', root)
    expect(result).toEqual({addedPostId: 'id-2'})
    const second = result!.addedPostId
    expect(Object.keys(store.getState().posts)).toEqual(['id-1', second])
  })

  test('inserts mid-thread without disturbing surrounding order', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    const second = store.actions.addPost('after', root)!.addedPostId // id-2
    const third = store.actions.addPost('after', second)!.addedPostId // id-3
    const between = store.actions.addPost('after', root)!.addedPostId // id-4
    expect(Object.keys(store.getState().posts)).toEqual([
      root,
      between,
      second,
      third,
    ])
  })

  test('marks state dirty', () => {
    const store = createTestStore()
    expect(store.getState().isDirty).toBe(false)
    const result = store.actions.addPost('after', rootPostId(store))
    expect(result).toEqual({addedPostId: 'id-2'})
    expect(store.getState().isDirty).toBe(true)
  })

  test('is a no-op when the target id is unknown', () => {
    const store = createTestStore()
    const before = store.getState()
    const notify = jest.fn()
    store.subscribe(notify)
    const result = store.actions.addPost('after', 'does-not-exist')
    expect(result).toBeUndefined()
    expect(store.getState()).toBe(before)
    expect(notify).not.toHaveBeenCalled()
    expect(store.getState().isDirty).toBe(false)
    expect(Object.keys(store.getState().posts).length).toBe(1)
  })
  test('returns undefined after the store is destroyed', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    const before = store.getState()
    store.destroy()

    expect(store.actions.addPost('after', root)).toBeUndefined()
    expect(store.getState()).toBe(before)
    expect(Object.keys(store.getState().posts)).toEqual([root])
  })
})

describe('addPost("before")', () => {
  test('inserts a new post immediately before the target and returns its id', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    const result = store.actions.addPost('before', root)
    expect(result).toEqual({addedPostId: 'id-2'})
    const newId = result!.addedPostId
    expect(Object.keys(store.getState().posts)).toEqual([newId, root])
  })

  test('inserts mid-thread without disturbing surrounding order', () => {
    const store = createTestStore()
    const a = rootPostId(store)
    const b = store.actions.addPost('after', a)!.addedPostId
    const c = store.actions.addPost('after', b)!.addedPostId
    const before = store.actions.addPost('before', c)!.addedPostId
    expect(Object.keys(store.getState().posts)).toEqual([a, b, before, c])
  })

  test('is a no-op when the target id is unknown', () => {
    const store = createTestStore()
    const before = store.getState()
    const result = store.actions.addPost('before', 'does-not-exist')
    expect(result).toBeUndefined()
    expect(store.getState()).toBe(before)
  })
})

describe('removePost', () => {
  test('removes the matching post and marks dirty', () => {
    const store = createTestStore()
    const a = rootPostId(store)
    const b = store.actions.addPost('after', a)!.addedPostId
    store.actions.removePost(b)
    expect(Object.keys(store.getState().posts)).toEqual([a])
    expect(store.getState().isDirty).toBe(true)
  })

  test('refuses to remove the last remaining post', () => {
    const store = createTestStore()
    const a = rootPostId(store)
    const before = store.getState()
    store.actions.removePost(a)
    expect(store.getState()).toBe(before)
    expect(Object.keys(store.getState().posts).length).toBe(1)
  })

  test('is a no-op when postId is unknown', () => {
    const store = createTestStore()
    store.actions.addPost('after', rootPostId(store))
    const before = store.getState()
    store.actions.removePost('does-not-exist')
    expect(store.getState()).toBe(before)
    expect(Object.keys(store.getState().posts).length).toBe(2)
  })
})

const postUri = 'https://bsky.app/profile/example.com/post/abc'
const recordLink = {
  type: 'record',
  kind: 'post',
  record: {
    uri: 'at://did:plc:example/app.bsky.feed.post/abc',
    cid: 'cid-1',
  },
  view: undefined,
} as unknown as ResolvedLink

function makeStore(initialState?: ThreadStoreInitialState) {
  return createTestStore({
    initialState: initialState ?? {
      posts: [{}, {}, {}],
    },
  })
}

describe('movePost', () => {
  test('moves posts to arbitrary final indexes', () => {
    const store = makeStore()
    const before = store.getState()
    const postRefs = Object.values(before.posts)
    const notify = jest.fn()
    store.subscribe(notify)

    expect(store.actions.movePost('id-1', 1)).toEqual({
      movedPostId: 'id-1',
    })
    expect(Object.keys(store.getState().posts)).toEqual([
      'id-2',
      'id-1',
      'id-3',
    ])
    expect(store.getState().posts['id-1']).toBe(postRefs[0])
    expect(store.getState().posts['id-2']).toBe(postRefs[1])
    expect(store.getState().posts['id-3']).toBe(postRefs[2])

    expect(store.actions.movePost('id-1', 2)).toEqual({
      movedPostId: 'id-1',
    })
    expect(Object.keys(store.getState().posts)).toEqual([
      'id-2',
      'id-3',
      'id-1',
    ])

    expect(store.actions.movePost('id-1', 1)).toEqual({
      movedPostId: 'id-1',
    })
    expect(Object.keys(store.getState().posts)).toEqual([
      'id-2',
      'id-1',
      'id-3',
    ])

    expect(store.actions.movePost('id-1', 0)).toEqual({
      movedPostId: 'id-1',
    })
    expect(Object.keys(store.getState().posts)).toEqual([
      'id-1',
      'id-2',
      'id-3',
    ])
    expect(notify).toHaveBeenCalledTimes(4)
    expect(store.getState().isDirty).toBe(true)
  })

  test('preserves identity and avoids notification for same-position and invalid moves', () => {
    const store = makeStore()
    const before = store.getState()
    const notify = jest.fn()
    store.subscribe(notify)

    expect(store.actions.movePost('id-1', 0)).toBeUndefined()
    expect(store.actions.movePost('id-2', 1)).toBeUndefined()
    expect(store.actions.movePost('id-3', 2)).toBeUndefined()
    expect(store.actions.movePost('missing', 1)).toBeUndefined()
    expect(store.actions.movePost('id-2', -1)).toBeUndefined()
    expect(store.actions.movePost('id-2', 3)).toBeUndefined()
    expect(store.actions.movePost('id-2', 1.5)).toBeUndefined()

    expect(store.getState()).toBe(before)
    expect(notify).not.toHaveBeenCalled()
    expect(store.getState().isDirty).toBe(false)
  })

  test('does not publish or notify after destruction', () => {
    const store = makeStore()
    const before = store.getState()
    const notify = jest.fn()
    store.subscribe(notify)
    store.destroy()

    expect(store.actions.movePost('id-2', 0)).toBeUndefined()
    expect(store.getState()).toBe(before)
    expect(notify).not.toHaveBeenCalled()
  })
})

describe('movePost async ownership', () => {
  test('keeps mixed attachment ownership addressable after a move', async () => {
    let resolveResolvedLink!: (link: ResolvedLink) => void
    const linkPromise = new Promise<ResolvedLink>(resolve => {
      resolveResolvedLink = resolve
    })
    const mockResolveLink = jest.fn<typeof resolveLink>()
    mockResolveLink.mockReturnValue(linkPromise)

    type ImageOptions = Parameters<
      NonNullable<UploadWorkerOverrides['startImageUpload']>
    >[0]
    let imageOptions!: ImageOptions
    const cancel = jest.fn()
    const startImageUpload = jest.fn((options: ImageOptions) => {
      imageOptions = options
      return {cancel}
    })

    const store = createTestStore({
      initialState: {
        posts: [
          {
            text: 'image post',
            attachments: {
              media: {
                kind: 'images',
                items: [{uri: 'file:///image.jpg', width: 100, height: 80}],
              },
            },
          },
          {
            text: 'record post',
            attachments: {record: {kind: 'link', uri: postUri}},
          },
          {text: 'third post'},
        ],
      },
      __resolveLink: mockResolveLink,
      __uploadWorkers: {startImageUpload},
    })
    const [imagePostId, recordPostId, thirdPostId] = Object.keys(
      store.getState().posts,
    )
    const before = store.getState()
    const imagePost = before.posts[imagePostId]
    const recordPost = before.posts[recordPostId]
    const media = imagePost.attachments.media
    if (media?.state !== 'resolved' || media.kind !== 'images') {
      throw new Error('expected initial image attachment')
    }
    const mediaItem = media.items[0]

    expect(store.actions.movePost(imagePostId, 1)).toEqual({
      movedPostId: imagePostId,
    })
    expect(Object.keys(store.getState().posts)).toEqual([
      recordPostId,
      imagePostId,
      thirdPostId,
    ])
    expect(store.getState().posts[imagePostId]).toBe(imagePost)
    expect(store.getState().posts[recordPostId]).toBe(recordPost)
    expect(store.getState().posts[imagePostId].attachments.media).toBe(media)
    expect(media.items[0]).toBe(mediaItem)
    expect(startImageUpload).toHaveBeenCalledTimes(1)
    expect(cancel).not.toHaveBeenCalled()

    const blob = {
      $type: 'blob',
      ref: {$link: 'uploaded-image'},
      mimeType: 'image/jpeg',
      size: 1,
    } as never
    const uploaded: UploadStatus = {state: 'uploaded', blob}
    imageOptions.attempt.reportStatus({status: uploaded})
    expect(store.getState().posts[imagePostId].attachments.media).toMatchObject(
      {
        kind: 'images',
        items: [{id: mediaItem.id, upload: uploaded}],
      },
    )

    resolveResolvedLink(recordLink)
    await linkPromise
    await Promise.resolve()
    expect(
      store.getState().posts[recordPostId].attachments.record,
    ).toMatchObject({
      state: 'resolved',
      kind: 'post',
    })
    expect(Object.keys(store.getState().posts)).toEqual([
      recordPostId,
      imagePostId,
      thirdPostId,
    ])
    store.destroy()
  })
})

describe('explicit post tags', () => {
  test('copies edits, marks dirty, and preserves no-op identity', () => {
    const store = createTestStore({
      __createId: () => 'post-1',
      initialState: {posts: [{tags: ['one']}]},
    })
    const before = store.getState()
    const notify = jest.fn()
    store.subscribe(notify)

    const tags = ['one', 'two']
    store.actions.setPostTags('post-1', tags)
    const after = store.getState()
    tags.push('caller mutation')

    expect(after.posts['post-1'].tags).toEqual(['one', 'two'])
    expect(after.isDirty).toBe(true)
    expect(after).not.toBe(before)
    expect(notify).toHaveBeenCalledTimes(1)

    store.actions.setPostTags('post-1', ['one', 'two'])
    expect(store.getState()).toBe(after)
    expect(notify).toHaveBeenCalledTimes(1)
  })
})

function langsOf(store: ReturnType<typeof createTestStore>) {
  return Object.values(store.getState().posts).map(post => post.langs)
}

describe('default post languages', () => {
  test('the initial empty post gets the defaults', () => {
    const store = createTestStore({defaultLanguages: ['en', 'de']})
    expect(langsOf(store)).toEqual([['en', 'de']])
  })

  test('posts added later get the defaults', () => {
    const store = createTestStore({defaultLanguages: ['en']})
    const root = rootPostId(store)
    const after = store.actions.addPost('after', root)!.addedPostId
    store.actions.addPost('before', after)
    expect(langsOf(store)).toEqual([['en'], ['en'], ['en']])
  })

  test('explicit initial languages are kept', () => {
    const store = createTestStore({
      defaultLanguages: ['en'],
      initialState: {posts: [{langs: ['fr']}, {text: 'no langs'}]},
    })
    expect(langsOf(store)).toEqual([['fr'], ['en']])
  })

  test('empty initial languages get the defaults', () => {
    const store = createTestStore({
      defaultLanguages: ['en'],
      initialState: {posts: [{langs: []}]},
    })
    expect(langsOf(store)).toEqual([['en']])
  })

  test('mutating the caller array afterwards changes nothing', () => {
    const defaults = ['en']
    const store = createTestStore({defaultLanguages: defaults})
    defaults.push('de')
    const root = rootPostId(store)
    store.actions.addPost('after', root)
    expect(langsOf(store)).toEqual([['en'], ['en']])
  })

  test('posts do not share the default array', () => {
    const defaults = ['en']
    const store = createTestStore({defaultLanguages: defaults})
    const root = rootPostId(store)
    store.actions.addPost('after', root)
    const [first, second] = langsOf(store)
    expect(first).not.toBe(second)
    expect(first).not.toBe(defaults)
    expect(second).not.toBe(defaults)
  })

  test('applying defaults does not mark the store dirty', () => {
    const store = createTestStore({defaultLanguages: ['en']})
    expect(store.getState().isDirty).toBe(false)
  })

  test('setPostLanguages keeps an explicit empty list', () => {
    const store = createTestStore({defaultLanguages: ['en']})
    const root = rootPostId(store)
    store.actions.setPostLanguages(root, [])
    expect(store.getState().posts[root].langs).toEqual([])
    expect(store.getState().isDirty).toBe(true)
  })
})

const mentionRule = {
  $type: 'app.bsky.feed.threadgate#mentionRule',
} as const
const followerRule = {
  $type: 'app.bsky.feed.threadgate#followerRule',
} as const
const followingRule = {
  $type: 'app.bsky.feed.threadgate#followingRule',
} as const
const listRule = (list: string) => ({
  $type: 'app.bsky.feed.threadgate#listRule',
  list,
})
const disableRule = {
  $type: 'app.bsky.feed.postgate#disableRule',
} as const

function unknownThreadgateRule() {
  return {
    $type: 'app.bsky.feed.threadgate#futureRule',
    nested: {enabled: true, values: ['opaque']},
  } as unknown as ThreadgateAllowRule
}

function unknownPostgateRule() {
  return {
    $type: 'app.bsky.feed.postgate#futureRule',
    nested: {enabled: true, values: ['opaque']},
  } as unknown as PostgateEmbeddingRule
}

type OpaqueRule = {nested: {enabled: boolean; values?: string[]}}

function opaqueRule(value: unknown) {
  return value as OpaqueRule
}

describe('threadgate and postgate state', () => {
  test('defaults to allow-all replies and allow-all quoting without background work', () => {
    const store = createTestStore()

    expect(store.getState()).toMatchObject({
      threadgateAllowRules: undefined,
      postgateEmbeddingRules: [],
      isDirty: false,
    })
    store.destroy()
  })

  test('preserves undefined everybody versus an explicit empty nobody setting', () => {
    const everybody = createTestStore({
      initialState: {threadgateAllowRules: undefined},
    })
    const nobody = createTestStore({initialState: {threadgateAllowRules: []}})

    expect(everybody.getState().threadgateAllowRules).toBeUndefined()
    expect(nobody.getState().threadgateAllowRules).toEqual([])
    everybody.destroy()
    nobody.destroy()
  })

  test('treats switching between undefined and empty allow rules as a change', () => {
    const store = createTestStore({
      initialState: {threadgateAllowRules: undefined},
    })
    const notify = jest.fn()
    store.subscribe(notify)

    store.actions.setThreadgateAllowRules([])
    expect(store.getState().threadgateAllowRules).toEqual([])
    expect(store.getState().isDirty).toBe(true)
    expect(notify).toHaveBeenCalledTimes(1)

    store.actions.setThreadgateAllowRules(undefined)
    expect(store.getState().threadgateAllowRules).toBeUndefined()
    expect(notify).toHaveBeenCalledTimes(2)

    const latest = store.getState()
    store.actions.setThreadgateAllowRules(undefined)
    expect(store.getState()).toBe(latest)
    expect(notify).toHaveBeenCalledTimes(2)
    store.destroy()
  })

  test('preserves every supported rule, multiple lists, and opaque rules', () => {
    const threadgateAllowRules = [
      mentionRule,
      followerRule,
      followingRule,
      listRule('at://did:plc:list-one/app.bsky.graph.list/one'),
      listRule('at://did:plc:list-two/app.bsky.graph.list/two'),
      unknownThreadgateRule(),
    ] as unknown as ThreadgateAllowRule[]
    const postgateEmbeddingRules = [
      disableRule,
      unknownPostgateRule(),
    ] as unknown as PostgateEmbeddingRule[]
    const store = createTestStore({
      initialState: {
        threadgateAllowRules,
        postgateEmbeddingRules,
      },
    })

    expect(store.getState().threadgateAllowRules).toEqual(threadgateAllowRules)
    expect(store.getState().postgateEmbeddingRules).toEqual(
      postgateEmbeddingRules,
    )
    expect(store.getState().threadgateAllowRules).not.toBe(threadgateAllowRules)
    expect(store.getState().threadgateAllowRules?.[5]).not.toBe(
      threadgateAllowRules[5],
    )
    expect(store.getState().postgateEmbeddingRules[1]).not.toBe(
      postgateEmbeddingRules[1],
    )

    threadgateAllowRules.push(mentionRule)
    postgateEmbeddingRules.push(disableRule)
    opaqueRule(threadgateAllowRules[5]).nested.enabled = false
    opaqueRule(postgateEmbeddingRules[1]).nested.enabled = false
    expect(store.getState().threadgateAllowRules).toHaveLength(6)
    expect(store.getState().postgateEmbeddingRules).toHaveLength(2)
    expect(
      opaqueRule(store.getState().threadgateAllowRules?.[5]).nested.enabled,
    ).toBe(true)
    expect(
      opaqueRule(store.getState().postgateEmbeddingRules[1]).nested.enabled,
    ).toBe(true)
    store.destroy()
  })

  test('gate edits are dirty, isolated, structurally shared, and no-op when values repeat', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    const other = store.actions.addPost('after', root)!.addedPostId
    const before = store.getState()
    const notify = jest.fn()
    store.subscribe(notify)
    const rules = [unknownThreadgateRule()] as ThreadgateAllowRule[]

    store.actions.setThreadgateAllowRules(rules)
    const afterThreadgate = store.getState()
    expect(afterThreadgate.isDirty).toBe(true)
    expect(notify).toHaveBeenCalledTimes(1)
    expect(afterThreadgate.posts[root]).toBe(before.posts[root])
    expect(afterThreadgate.posts[other]).toBe(before.posts[other])
    rules.push(mentionRule)
    opaqueRule(rules[0]).nested.enabled = false
    expect(afterThreadgate.threadgateAllowRules).toHaveLength(1)
    expect(
      opaqueRule(afterThreadgate.threadgateAllowRules?.[0]).nested.enabled,
    ).toBe(true)

    store.actions.setThreadgateAllowRules([
      {
        ...unknownThreadgateRule(),
        nested: {enabled: true, values: ['opaque']},
      } as unknown as ThreadgateAllowRule,
    ])
    expect(notify).toHaveBeenCalledTimes(1)
    expect(store.getState()).toBe(afterThreadgate)

    const postgateRules = [unknownPostgateRule()] as PostgateEmbeddingRule[]
    store.actions.setPostgateEmbeddingRules(postgateRules)
    const afterPostgate = store.getState()
    expect(notify).toHaveBeenCalledTimes(2)
    expect(afterPostgate.posts[root]).toBe(before.posts[root])
    expect(afterPostgate.posts[other]).toBe(before.posts[other])
    postgateRules.push(disableRule)
    opaqueRule(postgateRules[0]).nested.enabled = false
    expect(afterPostgate.postgateEmbeddingRules).toHaveLength(1)
    expect(
      opaqueRule(afterPostgate.postgateEmbeddingRules[0]).nested.enabled,
    ).toBe(true)
    store.actions.setPostgateEmbeddingRules([unknownPostgateRule()])
    expect(notify).toHaveBeenCalledTimes(2)
    expect(store.getState()).toBe(afterPostgate)

    store.actions.setThreadgateAllowRules([])
    const latest = store.getState()
    expect(notify).toHaveBeenCalledTimes(3)
    expect(latest.posts[root]).toBe(before.posts[root])
    expect(latest.posts[other]).toBe(before.posts[other])
    expect(afterThreadgate.threadgateAllowRules?.[0]).toEqual(
      unknownThreadgateRule(),
    )
    expect(latest.threadgateAllowRules).toEqual([])
    store.actions.setThreadgateAllowRules([])
    expect(notify).toHaveBeenCalledTimes(3)
    expect(store.getState()).toBe(latest)
    store.destroy()
  })

  test('gates survive ordinary post and media edits and are guarded after destroy', () => {
    jest.useFakeTimers()
    const store = createTestStore({
      initialState: {
        threadgateAllowRules: [mentionRule],
        postgateEmbeddingRules: [disableRule],
      },
    })
    const root = rootPostId(store)
    const before = store.getState()
    store.actions.setPostText(root, 'text')
    const second = store.actions.addPost('after', root)!.addedPostId
    store.actions.addMedia(root, [
      {kind: 'image', uri: 'file:///image.jpg', width: 10, height: 10},
    ])
    store.actions.removePost(second)
    jest.runAllTimers()

    expect(store.getState().threadgateAllowRules).toEqual([mentionRule])
    expect(store.getState().postgateEmbeddingRules).toEqual([disableRule])
    expect(store.getState().threadgateAllowRules).toBe(
      before.threadgateAllowRules,
    )
    expect(store.getState().postgateEmbeddingRules).toBe(
      before.postgateEmbeddingRules,
    )

    store.destroy()
    const destroyed = store.getState()
    store.actions.setThreadgateAllowRules([])
    store.actions.setPostgateEmbeddingRules([])
    expect(store.getState()).toBe(destroyed)
    jest.useRealTimers()
  })

  test('link resolution does not alter shared gate configuration', async () => {
    const resolvedRecord = {
      type: 'record',
      kind: 'post',
      record: {
        uri: 'at://did:plc:author/app.bsky.feed.post/one',
        cid: 'cid',
      },
    } as unknown as ResolvedLink
    let resolveLink!: () => void
    const linkPromise = new Promise<void>(resolve => {
      resolveLink = resolve
    })
    const store = createTestStore({
      initialState: {
        threadgateAllowRules: [],
        postgateEmbeddingRules: [disableRule],
        posts: [
          {
            attachments: {
              record: {kind: 'link', uri: 'https://example.com/post'},
            },
          },
        ],
      },
      __resolveLink: async () => {
        await linkPromise
        return resolvedRecord
      },
    })
    const before = store.getState()
    resolveLink()
    await linkPromise
    await Promise.resolve()

    expect(store.getState().threadgateAllowRules).toBe(
      before.threadgateAllowRules,
    )
    expect(store.getState().postgateEmbeddingRules).toBe(
      before.postgateEmbeddingRules,
    )
    store.destroy()
  })
})

describe('subscribe / getState', () => {
  test('listener fires on a real change and getState returns a new reference', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    const before = store.getState()
    const fn = jest.fn()
    const unsubscribe = store.subscribe(fn)

    store.actions.setPostText(root, 'hello')

    expect(fn).toHaveBeenCalledTimes(1)
    const after = store.getState()
    expect(after).not.toBe(before)
    expect(after.posts[root].text).toBe('hello')
    expect(before.posts[root].text).toBe('')
    expect(before.isDirty).toBe(false)
    unsubscribe()
  })

  test('listener does not fire on a no-op and state ref is preserved', () => {
    const store = createTestStore()
    const before = store.getState()
    const fn = jest.fn()
    store.subscribe(fn)

    store.actions.setPostText('does-not-exist', 'hello')

    expect(fn).not.toHaveBeenCalled()
    expect(store.getState()).toBe(before)
  })

  test('unsubscribed listeners stop receiving notifications', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    const fn = jest.fn()
    const unsubscribe = store.subscribe(fn)

    store.actions.setPostText(root, 'a')
    expect(fn).toHaveBeenCalledTimes(1)
    unsubscribe()
    store.actions.setPostText(root, 'b')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  test('attachment mutations preserve old snapshots and unrelated post references', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    const other = store.actions.addPost('after', root)!.addedPostId
    const before = store.getState()
    const {
      addedMediaIds: [mediaId],
    } = store.actions.addMedia(root, [
      {kind: 'image', uri: 'file:///a.jpg', width: 10, height: 10},
    ])!
    expect(before.posts[root].attachments.media).toBeUndefined()
    expect(store.getState().posts[other]).toBe(before.posts[other])
    const added = store.getState()
    store.actions.setMediaAltText(root, mediaId, 'alt')
    const media = added.posts[root].attachments.media
    if (media?.state !== 'resolved' || media.kind !== 'images')
      throw new Error('expected images')
    expect(media.items[0].altText).toBe('')
    store.actions.removeMediaAttachment(root)
    expect(added.posts[root].attachments.media).toBe(media)
    store.actions.removePost(other)
    expect(before.posts[other]).toBeDefined()
    store.destroy()
  })

  test('language and label setters copy caller arrays and preserve old snapshots', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    const before = store.getState()
    const languages = ['en']
    const labels = ['sexual']

    store.actions.setPostLanguages(root, languages)
    store.actions.setPostLabels(root, labels)
    const after = store.getState()
    languages.push('fr')
    labels.push('nudity')

    expect(before.posts[root].langs).toEqual([])
    expect(before.posts[root].labels).toEqual([])
    expect(after.posts[root].langs).toEqual(['en'])
    expect(after.posts[root].labels).toEqual(['sexual'])
    store.destroy()
  })

  test('setPostLanguages equal value does not notify or dirty the store', () => {
    const store = createTestStore({
      initialState: {posts: [{langs: ['en'], labels: ['sexual']}]},
    })
    const root = rootPostId(store)
    const before = store.getState()
    const notify = jest.fn()
    store.subscribe(notify)

    store.actions.setPostLanguages(root, ['en'])

    expect(notify).not.toHaveBeenCalled()
    expect(store.getState()).toBe(before)
    expect(store.getState().isDirty).toBe(false)
    store.destroy()
  })

  test('setPostLabels equal value does not notify or dirty the store', () => {
    const store = createTestStore({
      initialState: {posts: [{langs: ['en'], labels: ['sexual']}]},
    })
    const root = rootPostId(store)
    const before = store.getState()
    const notify = jest.fn()
    store.subscribe(notify)

    store.actions.setPostLabels(root, ['sexual'])

    expect(notify).not.toHaveBeenCalled()
    expect(store.getState()).toBe(before)
    expect(store.getState().isDirty).toBe(false)
    store.destroy()
  })

  test('empty slot removals preserve the snapshot', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    const before = store.getState()
    store.actions.removeRecordAttachment(root)
    store.actions.removeMediaAttachment(root)
    store.actions.setPostText(root, '')
    expect(store.getState()).toBe(before)
  })

  test('destroy clears subscribers and stops further notifications', () => {
    const store = createTestStore()
    const root = rootPostId(store)
    const fn = jest.fn()
    store.subscribe(fn)

    store.destroy()
    store.actions.setPostText(root, 'after destroy')
    expect(fn).not.toHaveBeenCalled()
  })
})
