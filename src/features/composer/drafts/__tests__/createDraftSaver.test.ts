import {type Client, getMain, XrpcResponseError} from '@atproto/lex'
import {describe, expect, jest, test} from '@jest/globals'

/* The drafts index check compares drafts with lexToJson, which needs real CIDs. */
jest.unmock('multiformats/cid')
/* Avoid loading the UI module chain through the real link resolver. */
jest.mock('#/lib/api/resolve')
jest.mock('#/features/composer/drafts/draftMediaStorage', () => ({}))

import {
  createTestStore,
  deferred,
  flush,
  manualUploadWorkers,
  rootPostId,
} from '#/features/composer/__tests__/testUtils'
import {createDraftSaver} from '#/features/composer/drafts/createDraftSaver'
import {type DraftMediaStorage} from '#/features/composer/drafts/types'
import {getMediaItems} from '#/features/composer/store/media'
import {type ThreadStoreInitialState} from '#/features/composer/store/types'
import {app} from '#/lexicons'

type Store = ReturnType<typeof createTestStore>

function setup({
  initialState,
  stored = [],
  respond = () => Promise.resolve({id: 'draft-1'}),
  missingFiles = [],
  failCopy,
  indexLag = 0,
}: {
  initialState?: ThreadStoreInitialState
  /** Local refs already in draft storage. */
  stored?: string[]
  respond?: (method: 'create' | 'update') => Promise<unknown>
  missingFiles?: string[]
  /** Which copy (1-based) fails to store. */
  failCopy?: number
  /** How many drafts index reads miss the latest save. */
  indexLag?: number
} = {}) {
  const events: string[] = []
  const storedRefs = new Set(stored)
  let copies = 0
  const storage: DraftMediaStorage = {
    exists: ref => Promise.resolve(storedRefs.has(ref)),
    save: (ref, uri) => {
      if (++copies === failCopy) return Promise.reject(new Error('disk full'))
      events.push(`save ${ref} ${uri}`)
      storedRefs.add(ref)
      return Promise.resolve()
    },
    remove: ref => {
      events.push(`remove ${ref}`)
      storedRefs.delete(ref)
      return Promise.resolve()
    },
    fileExists: uri => !missingFiles.includes(uri),
  }
  const call = jest.fn((method: unknown, input: unknown) => {
    const kind = method === app.bsky.draft.createDraft ? 'create' : 'update'
    events.push(kind)
    return respond(kind).then(response => {
      const sent = input as {draft: {id?: string; draft?: unknown}}
      indexed = {
        id: sent.draft.id ?? (response as {id: string}).id,
        draft: sent.draft.draft ?? sent.draft,
      }
      lagging = indexLag
      return response
    })
  })
  /* A drafts index that shows each save only after `indexLag` reads. */
  let indexed: {id: string; draft: unknown} | undefined
  let lagging = 0
  const getDrafts = jest.fn(() => {
    const visible = indexed && lagging-- <= 0
    return Promise.resolve({drafts: visible ? [indexed] : []})
  })
  const client = {
    call: (method: unknown, input: unknown) =>
      method === app.bsky.draft.getDrafts ? getDrafts() : call(method, input),
  } as unknown as Client
  const uploads = manualUploadWorkers()
  const store = createTestStore({
    initialState,
    __uploadWorkers: uploads.workers,
  })
  let n = 0
  const saver = createDraftSaver({
    store,
    client,
    defaultLanguages: ['en'],
    storage,
    deviceId: 'device-1',
    deviceName: 'Test device',
    createId: () => `new-${++n}`,
  })
  return {store, saver, events, call, getDrafts, uploads, storedRefs}
}

function items(store: Store) {
  return getMediaItems({
    media: store.getState().posts[rootPostId(store)].attachments.media,
  })
}

function addImage(store: Store, uri: string) {
  store.actions.addMedia(rootPostId(store), [{kind: 'image', uri}])
}

/** A genuine server response error, as the lex client throws for non-2xx. */
function xrpcError(status: number, error: string) {
  const body = {error, message: 'detail'}
  return new XrpcResponseError(
    getMain(app.bsky.draft.createDraft),
    new Response(JSON.stringify(body), {
      status,
      headers: {'content-type': 'application/json'},
    }),
    {encoding: 'application/json', body},
  )
}

/** An opened draft whose two images are already in draft storage. */
const openedDraft: ThreadStoreInitialState = {
  draftId: 'draft-1',
  posts: [
    {
      attachments: {
        media: {
          kind: 'images',
          items: [
            {uri: 'file:///loaded/a.jpg', localRefPath: 'image:a'},
            {uri: 'file:///loaded/b.jpg', localRefPath: 'image:b'},
          ],
        },
      },
    },
  ],
}

describe('createDraftSaver', () => {
  test('stores new media before creating the draft, then updates it reusing what it stored', async () => {
    const {store, saver, events, call} = setup()
    addImage(store, 'file:///a.jpg')

    expect(await saver.save()).toEqual({ok: true, draftId: 'draft-1'})
    expect(events).toEqual(['save image:new-1 file:///a.jpg', 'create'])
    expect(store.getState()).toMatchObject({draftId: 'draft-1', isDirty: false})
    expect(items(store)[0]).toMatchObject({localRefPath: 'image:new-1'})

    store.actions.setPostText(rootPostId(store), 'edited')
    expect(await saver.save()).toEqual({ok: true, draftId: 'draft-1'})
    expect(events.slice(2)).toEqual(['update'])
    expect(call.mock.calls[1][1]).toMatchObject({
      draft: {id: 'draft-1', draft: {posts: [{text: 'edited'}]}},
    })
    store.destroy()
  })

  test('resolves only once the drafts index shows the saved contents', async () => {
    jest.useFakeTimers()
    try {
      const {store, saver, getDrafts} = setup({indexLag: 1})
      store.actions.setPostText(rootPostId(store), 'indexed')
      let settled = false
      const result = saver.save().then(value => {
        settled = true
        return value
      })
      await jest.advanceTimersByTimeAsync(0)
      expect(getDrafts).toHaveBeenCalledTimes(1)
      expect(settled).toBe(false)

      await jest.advanceTimersByTimeAsync(1000)
      expect(await result).toEqual({ok: true, draftId: 'draft-1'})
      expect(getDrafts).toHaveBeenCalledTimes(2)
      store.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  test('an edit made during a save adopts the draft but stays dirty', async () => {
    const created = deferred<unknown>()
    const {store, saver} = setup({respond: () => created.promise})
    store.actions.setPostText(rootPostId(store), 'first')
    const saving = saver.save()
    await flush()

    store.actions.setPostText(rootPostId(store), 'second')
    created.resolve({id: 'draft-1'})
    expect(await saving).toEqual({ok: true, draftId: 'draft-1'})
    expect(store.getState()).toMatchObject({draftId: 'draft-1', isDirty: true})
    store.destroy()
  })

  test('saves run one at a time, so a queued save updates the draft the first created', async () => {
    const created = deferred<unknown>()
    const {store, saver, events} = setup({
      respond: kind =>
        kind === 'create' ? created.promise : Promise.resolve(),
    })
    const first = saver.save()
    const second = saver.save()
    await flush()
    expect(events).toEqual(['create'])

    created.resolve({id: 'draft-1'})
    expect(await first).toEqual({ok: true, draftId: 'draft-1'})
    expect(await second).toEqual({ok: true, draftId: 'draft-1'})
    expect(events).toEqual(['create', 'update'])
    store.destroy()
  })

  test.each([
    ['save-rejected', xrpcError(400, 'InvalidRequest')],
    ['draft-limit-reached', xrpcError(400, 'DraftLimitReached')],
  ])(
    'a rejected save (%s) deletes its new copies and changes nothing',
    async (code, cause) => {
      const {store, saver, events} = setup({
        respond: () => Promise.reject(cause),
      })
      addImage(store, 'file:///a.jpg')

      expect(await saver.save()).toMatchObject({ok: false, error: {code}})
      expect(events).toEqual([
        'save image:new-1 file:///a.jpg',
        'create',
        'remove image:new-1',
      ])
      expect(store.getState()).toMatchObject({
        draftId: undefined,
        isDirty: true,
      })
      store.destroy()
    },
  )

  test('a failed copy deletes the copies before it and never reaches the server', async () => {
    const {store, saver, events, call} = setup({failCopy: 2})
    addImage(store, 'file:///a.jpg')
    addImage(store, 'file:///b.jpg')

    expect(await saver.save()).toMatchObject({
      ok: false,
      error: {code: 'media-save-failed'},
    })
    expect(events).toEqual([
      'save image:new-1 file:///a.jpg',
      'remove image:new-1',
    ])
    expect(call).not.toHaveBeenCalled()
    store.destroy()
  })

  test('an uncertain update keeps its copies until a later save of the draft no longer needs them', async () => {
    let fail = true
    const {store, saver, events} = setup({
      initialState: openedDraft,
      stored: ['image:a', 'image:b'],
      respond: () =>
        fail ? Promise.reject(new Error('network')) : Promise.resolve(),
    })
    const [a, b] = items(store)
    store.actions.removeMediaItem(rootPostId(store), b.id)
    store.actions.replaceImageSource(rootPostId(store), a.id, {
      uri: 'file:///edited.jpg',
    })

    expect(await saver.save()).toMatchObject({
      ok: false,
      error: {code: 'save-uncertain'},
    })
    expect(events).toEqual(['save image:new-1 file:///edited.jpg', 'update'])

    fail = false
    expect(await saver.save()).toEqual({ok: true, draftId: 'draft-1'})
    /*
     * The edited image's original keeps its copy while the composition can
     * still reset to it; everything else this draft no longer uses goes.
     */
    expect(events.slice(2)).toEqual([
      'save image:new-2 file:///edited.jpg',
      'update',
      'remove image:b',
      'remove image:new-1',
    ])
    store.destroy()
  })

  test('copies for an uncertain new draft are never deleted', async () => {
    let fail = true
    const {store, saver, events} = setup({
      respond: () =>
        fail
          ? Promise.reject(new Error('network'))
          : Promise.resolve({id: 'draft-2'}),
    })
    addImage(store, 'file:///a.jpg')
    expect(await saver.save()).toMatchObject({
      error: {code: 'save-uncertain'},
    })

    fail = false
    expect(await saver.save()).toEqual({ok: true, draftId: 'draft-2'})
    expect(events.filter(event => event.startsWith('remove'))).toEqual([])
    store.destroy()
  })

  test.each([
    [
      'stores a kept compressed output',
      [],
      'save video:video/mp4:new-1.mp4 file:///encoded.mp4',
    ],
    [
      'falls back to the source when the output was deleted',
      ['file:///encoded.mp4'],
      'save video:video/quicktime:new-1.mov file:///source.mov',
    ],
  ])('%s', async (_label, missingFiles, expected) => {
    const {store, saver, events, uploads} = setup({missingFiles})
    store.actions.addMedia(rootPostId(store), [
      {kind: 'video', uri: 'file:///source.mov', mimeType: 'video/quicktime'},
    ])
    const release = jest.fn()
    const [attempt] = uploads.attempts
    attempt.attempt
      .retainCompressedVideo({
        video: {uri: 'file:///encoded.mp4', mimeType: 'video/mp4', size: 1},
        release,
      })
      ?.release()

    expect(await saver.save()).toMatchObject({ok: true})
    expect(events[0]).toBe(expected)
    store.destroy()
    /* The saver's hold never outlives the save. */
    expect(release).toHaveBeenCalledTimes(1)
  })
})
