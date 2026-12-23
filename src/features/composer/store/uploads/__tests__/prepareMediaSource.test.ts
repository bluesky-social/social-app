import {type ImagePickerAsset} from 'expo-image-picker'
import {type BlobRef} from '@atproto/lex'
import {afterEach, describe, expect, jest, test} from '@jest/globals'

let mockIsWeb = false
let mockIsAndroid = false
jest.mock('#/env', () =>
  /* Getters keep the flags live; object spread would copy current values. */
  Object.defineProperties(
    {...jest.requireActual<object>('#/env')},
    {
      IS_WEB: {get: () => mockIsWeb},
      IS_ANDROID: {get: () => mockIsAndroid},
    },
  ),
)
/* Avoid loading the UI module chain through the real link resolver. */
jest.mock('#/lib/api/resolve')

import {AbortError} from '#/lib/async/cancelable'
import {
  completedJobClient,
  createTestStore,
  deferred,
  flush,
  realUploadWorkers,
  rootPostId,
  testUploadRuntime,
} from '#/features/composer/__tests__/testUtils'
import {draftToInitialState} from '#/features/composer/adapters'
import {pastedMediaToInput} from '#/features/composer/adapters/pastedMedia'
import {type createThreadStore} from '#/features/composer/store'
import {getMediaItems} from '#/features/composer/store/media'
import {
  type AddMediaInput,
  type PostMediaItem,
  type ThreadStoreInitialState,
} from '#/features/composer/store/types'
import {
  type ImageUploadDependencies,
  type VideoUploadDependencies,
} from '#/features/composer/store/uploads/workers'
import {type app} from '#/lexicons'

afterEach(() => {
  mockIsWeb = false
  mockIsAndroid = false
  jest.restoreAllMocks()
})

/*
 * Restored draft media from the inbound adapter through the store into the real
 * upload workers. Only the platform helpers are fakes, and the metadata fake
 * enforces the real helper's argument shape for the current platform.
 */

const blob = (name: string) =>
  ({
    $type: 'blob',
    ref: {$link: name},
    mimeType: 'video/mp4',
    size: 1,
  }) as unknown as BlobRef

/** Mirrors the platform split in `view/com/composer/videos/metadata`. */
function strictVideoMetadata(result: Partial<ImagePickerAsset> = {}) {
  return jest.fn<VideoUploadDependencies['getVideoMetadata']>(
    (source: File | string, fallbackMimeType?: string) => {
      if (mockIsWeb && typeof source === 'string') {
        return Promise.reject(new Error('web metadata needs a File'))
      }
      if (!mockIsWeb && typeof source !== 'string') {
        return Promise.reject(new Error('native metadata needs a URI'))
      }
      return Promise.resolve({
        uri: typeof source === 'string' ? source : 'data:video/mp4;base64,',
        mimeType: fallbackMimeType ?? 'video/mp4',
        width: 1280,
        height: 720,
        duration: 4000,
        fileSize: 1234,
        ...result,
      })
    },
  )
}

/** Rejects with AbortError when the attempt is cancelled, like the real one. */
function pendingUntilAborted() {
  return jest.fn<VideoUploadDependencies['uploadVideo']>(
    ({signal}) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(new AbortError()))
      }),
  )
}

function fakeCopy() {
  const released: string[] = []
  let count = 0
  const copyVideoToCache = jest.fn<VideoUploadDependencies['copyVideoToCache']>(
    () => {
      const uri = `file:///cache/copy-${++count}.mp4`
      return Promise.resolve({uri, release: () => released.push(uri)})
    },
  )
  return {copyVideoToCache, released}
}

function videoDraft({
  path = 'video:video/mp4:one',
  captions = [{lang: 'en', content: 'WEBVTT'}],
}: {
  path?: string
  captions?: Array<{lang: string; content: string}>
} = {}): app.bsky.draft.defs.Draft {
  return {
    langs: ['en'],
    posts: [
      {text: 'first'},
      {
        text: 'second',
        embedVideos: [{localRef: {path}, alt: 'restored alt', captions}],
      },
    ],
  }
}

function imageDraft(): app.bsky.draft.defs.Draft {
  return {
    posts: [
      {
        text: 'images',
        embedImages: [
          {
            $type: 'app.bsky.draft.defs#draftEmbedImage',
            localRef: {path: 'image:one'},
            alt: 'image alt',
          },
        ],
      },
    ],
  }
}

async function restore({
  draft,
  loadedMedia,
  image,
  video,
}: {
  draft: app.bsky.draft.defs.Draft
  loadedMedia: Map<string, string>
  image?: Partial<ImageUploadDependencies>
  video?: Partial<VideoUploadDependencies>
}) {
  const initialState = await draftToInitialState({
    draftId: 'draft-1',
    draft,
    loadedMedia,
  })
  const store = createTestStore({
    initialState,
    __uploadWorkers: realUploadWorkers({image, video}),
  })
  return store
}

function lastPost(store: ReturnType<typeof createThreadStore>) {
  const {posts} = store.getState()
  const ids = Object.keys(posts)
  return {postId: ids[ids.length - 1], post: posts[ids[ids.length - 1]]}
}

function restoredVideo(store: ReturnType<typeof createThreadStore>) {
  const media = lastPost(store).post.attachments.media
  if (media?.state !== 'resolved' || media.kind !== 'video') {
    throw new Error('expected a restored video')
  }
  return media.item
}

function restoredImage(store: ReturnType<typeof createThreadStore>) {
  const media = lastPost(store).post.attachments.media
  if (media?.state !== 'resolved' || media.kind !== 'images') {
    throw new Error('expected restored images')
  }
  return media.items[0]
}

describe('web: restored object URLs', () => {
  test('a video is fetched once into a File for the probe and compressor, keeping draft data', async () => {
    mockIsWeb = true
    const url = 'blob:https://bsky.app/restored-video'
    const stored = new Blob(['video bytes'], {type: 'video/webm'})
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      blob: () => Promise.resolve(stored),
    } as Response)
    const revokeSpy = jest.spyOn(URL, 'revokeObjectURL')
    const getVideoMetadata = strictVideoMetadata()
    const compressVideo = jest.fn<VideoUploadDependencies['compressVideo']>(
      () => new Promise(() => {}),
    )
    const store = await restore({
      draft: videoDraft({path: 'video:video/webm:one'}),
      loadedMedia: new Map([['video:video/webm:one', url]]),
      video: {getVideoMetadata, compressVideo},
    })
    await flush()

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy).toHaveBeenCalledWith(url)
    const [probedFile, fallbackMimeType] = getVideoMetadata.mock.calls[0]
    expect(probedFile).toBeInstanceOf(File)
    expect((probedFile as File).type).toBe('video/webm')
    expect(fallbackMimeType).toBe('video/webm')
    /* The compressor reads the same File rather than fetching again. */
    expect(compressVideo.mock.calls[0][0].file).toBe(probedFile)
    expect(revokeSpy).not.toHaveBeenCalled()

    expect(restoredVideo(store)).toMatchObject({
      uri: url,
      localRefPath: 'video:video/webm:one',
      mimeType: 'video/webm',
      width: 1280,
      height: 720,
      duration: 4000,
      altText: 'restored alt',
      captions: [{lang: 'en', content: 'WEBVTT'}],
    })
    expect(store.getState()).toMatchObject({draftId: 'draft-1', isDirty: false})
    expect(
      Object.values(store.getState().posts).map(post => post.text),
    ).toEqual(['first', 'second'])
    store.destroy()
  })

  test('an image object URL reaches the image loader and compressor without a fetch', async () => {
    mockIsWeb = true
    const url = 'blob:https://bsky.app/restored-image'
    const fetchSpy = jest.spyOn(globalThis, 'fetch')
    const getImageDimensions = jest.fn<
      ImageUploadDependencies['getImageDimensions']
    >(() => Promise.resolve({width: 300, height: 200}))
    const compressImage = jest.fn<ImageUploadDependencies['compressImage']>(
      () => new Promise(() => {}),
    )
    const store = await restore({
      draft: imageDraft(),
      loadedMedia: new Map([['image:one', url]]),
      image: {getImageDimensions, compressImage},
    })
    await flush()

    expect(getImageDimensions).toHaveBeenCalledWith(url)
    expect(compressImage.mock.calls[0][0].source).toMatchObject({
      path: url,
      width: 300,
      height: 200,
    })
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(restoredImage(store)).toMatchObject({
      uri: url,
      width: 300,
      height: 200,
      altText: 'image alt',
      localRefPath: 'image:one',
    })
    expect(store.getState().isDirty).toBe(false)
    store.destroy()
  })
})

describe('android: restored draft videos', () => {
  test('the probe and compressor read an attempt-owned copy; the item keeps its durable source', async () => {
    mockIsAndroid = true
    const durable = 'file:///docs/bsky-draft-media/video%253Avideo%252Fmp4'
    const {copyVideoToCache, released} = fakeCopy()
    const getVideoMetadata = strictVideoMetadata()
    const compressVideo = jest.fn<VideoUploadDependencies['compressVideo']>(
      asset =>
        Promise.resolve({uri: asset.uri, size: 1234, mimeType: 'video/mp4'}),
    )
    const uploadVideo = pendingUntilAborted()
    const store = await restore({
      draft: videoDraft(),
      loadedMedia: new Map([['video:video/mp4:one', durable]]),
      video: {copyVideoToCache, getVideoMetadata, compressVideo, uploadVideo},
    })
    await flush()

    expect(copyVideoToCache).toHaveBeenCalledWith({
      uri: durable,
      mimeType: 'video/mp4',
    })
    expect(getVideoMetadata).toHaveBeenCalledWith(
      'file:///cache/copy-1.mp4',
      'video/mp4',
    )
    expect(compressVideo.mock.calls[0][0].uri).toBe('file:///cache/copy-1.mp4')
    /* A pass-through returns the copy's URI, so it lives until upload settles. */
    expect(uploadVideo.mock.calls[0][0].video.uri).toBe(
      'file:///cache/copy-1.mp4',
    )
    expect(released).toEqual([])
    expect(restoredVideo(store)).toMatchObject({
      uri: durable,
      localRefPath: 'video:video/mp4:one',
      width: 1280,
      height: 720,
    })
    expect(store.getState().isDirty).toBe(false)

    store.destroy()
    await flush()
    expect(released).toEqual(['file:///cache/copy-1.mp4'])
  })

  test('a retry makes a fresh copy, reuses metadata, and releases each copy', async () => {
    mockIsAndroid = true
    const durable = 'file:///docs/bsky-draft-media/restored'
    const {copyVideoToCache, released} = fakeCopy()
    const getVideoMetadata = strictVideoMetadata()
    const compressVideo = jest
      .fn<VideoUploadDependencies['compressVideo']>()
      .mockRejectedValueOnce(new Error('compression failed'))
      .mockResolvedValue({
        uri: 'file:///compressed.mp4',
        size: 1,
        mimeType: 'video/mp4',
      })
    const uploadVideo = jest.fn<VideoUploadDependencies['uploadVideo']>(() =>
      Promise.resolve({
        state: 'JOB_STATE_COMPLETED',
        jobId: 'job-1',
        blob: blob('video'),
      } as never),
    )
    const store = await restore({
      draft: videoDraft({captions: []}),
      loadedMedia: new Map([['video:video/mp4:one', durable]]),
      video: {
        copyVideoToCache,
        getVideoMetadata,
        compressVideo,
        uploadVideo,
        createVideoServiceClient: completedJobClient({blob: blob('video')}),
      },
    })
    await flush()

    const failed = restoredVideo(store)
    expect(failed.upload).toMatchObject({state: 'failed', retryable: true})
    expect(released).toEqual(['file:///cache/copy-1.mp4'])

    store.actions.retryMediaUpload(lastPost(store).postId, failed.id)
    await flush()

    expect(copyVideoToCache).toHaveBeenCalledTimes(2)
    expect(copyVideoToCache.mock.calls[1][0].uri).toBe(durable)
    expect(getVideoMetadata).toHaveBeenCalledTimes(1)
    expect(compressVideo.mock.calls[1][0]).toMatchObject({
      uri: 'file:///cache/copy-2.mp4',
      duration: 4000,
    })
    expect(restoredVideo(store).upload.state).toBe('uploaded')
    expect(released).toEqual([
      'file:///cache/copy-1.mp4',
      'file:///cache/copy-2.mp4',
    ])
    expect(restoredVideo(store).uri).toBe(durable)
    store.destroy()
  })

  test('a copy that finishes after disposal is released without probing', async () => {
    mockIsAndroid = true
    const copy = deferred<{uri: string; release: () => void}>()
    const release = jest.fn()
    const getVideoMetadata = strictVideoMetadata()
    const store = await restore({
      draft: videoDraft(),
      loadedMedia: new Map([['video:video/mp4:one', 'file:///durable']]),
      video: {copyVideoToCache: () => copy.promise, getVideoMetadata},
    })
    store.destroy()

    copy.resolve({uri: 'file:///cache/late.mp4', release})
    await flush()

    expect(release).toHaveBeenCalledTimes(1)
    expect(getVideoMetadata).not.toHaveBeenCalled()
  })

  test('removing the video during upload releases its copy', async () => {
    mockIsAndroid = true
    const {copyVideoToCache, released} = fakeCopy()
    const store = await restore({
      draft: videoDraft(),
      loadedMedia: new Map([['video:video/mp4:one', 'file:///durable']]),
      video: {
        copyVideoToCache,
        getVideoMetadata: strictVideoMetadata(),
        compressVideo: asset =>
          Promise.resolve({uri: asset.uri, size: 1, mimeType: 'video/mp4'}),
        uploadVideo: pendingUntilAborted(),
      },
    })
    await flush()
    expect(released).toEqual([])

    store.actions.removeMediaAttachment(lastPost(store).postId)
    await flush()
    expect(released).toEqual(['file:///cache/copy-1.mp4'])
    store.destroy()
  })

  test('a restored GIF uses the copy for dimensions and size, never the video probe', async () => {
    mockIsAndroid = true
    const {copyVideoToCache} = fakeCopy()
    const getImageDimensions = jest.fn<
      VideoUploadDependencies['getImageDimensions']
    >(() => Promise.resolve({width: 320, height: 240}))
    const getFileSize = jest.fn<VideoUploadDependencies['getFileSize']>(() =>
      Promise.resolve(2048),
    )
    const compressVideo = jest.fn<VideoUploadDependencies['compressVideo']>(
      () => new Promise(() => {}),
    )
    const store = await restore({
      draft: videoDraft({path: 'video:image/gif:one'}),
      loadedMedia: new Map([['video:image/gif:one', 'file:///durable-gif']]),
      video: {copyVideoToCache, getImageDimensions, getFileSize, compressVideo},
    })
    await flush()

    expect(copyVideoToCache).toHaveBeenCalledWith({
      uri: 'file:///durable-gif',
      mimeType: 'image/gif',
    })
    expect(getImageDimensions).toHaveBeenCalledWith('file:///cache/copy-1.mp4')
    expect(getFileSize).toHaveBeenCalledWith('file:///cache/copy-1.mp4')
    expect(compressVideo.mock.calls[0][0]).toMatchObject({
      mimeType: 'image/gif',
      fileSize: 2048,
      width: 320,
      height: 240,
    })
    store.destroy()
  })
})

describe('ios: restored draft media', () => {
  test('a restored GIF is prepared from the durable URI without the video probe', async () => {
    const getImageDimensions = jest.fn<
      VideoUploadDependencies['getImageDimensions']
    >(() => Promise.resolve({width: 320, height: 240}))
    const getFileSize = jest.fn<VideoUploadDependencies['getFileSize']>(() =>
      Promise.resolve(2048),
    )
    const compressVideo = jest.fn<VideoUploadDependencies['compressVideo']>(
      () => new Promise(() => {}),
    )
    /* getVideoMetadata and copyVideoToCache stay strict fakes that throw. */
    const store = await restore({
      draft: videoDraft({path: 'video:image/gif:one'}),
      loadedMedia: new Map([['video:image/gif:one', 'file:///durable-gif']]),
      video: {getImageDimensions, getFileSize, compressVideo},
    })
    await flush()

    expect(getImageDimensions).toHaveBeenCalledWith('file:///durable-gif')
    expect(getFileSize).toHaveBeenCalledWith('file:///durable-gif')
    expect(compressVideo.mock.calls[0][0]).toMatchObject({
      uri: 'file:///durable-gif',
      mimeType: 'image/gif',
      fileSize: 2048,
    })
    store.destroy()
  })

  test('a restored video is probed by URI without a copy', async () => {
    const getVideoMetadata = strictVideoMetadata()
    const store = await restore({
      draft: videoDraft(),
      loadedMedia: new Map([['video:video/mp4:one', 'file:///durable.mp4']]),
      video: {getVideoMetadata, compressVideo: () => new Promise(() => {})},
    })
    await flush()

    expect(getVideoMetadata).toHaveBeenCalledWith(
      'file:///durable.mp4',
      'video/mp4',
    )
    store.destroy()
  })

  test('an image metadata failure is a permanent upload failure, not a dropped image', async () => {
    const getImageDimensions = jest
      .fn<ImageUploadDependencies['getImageDimensions']>()
      .mockRejectedValue(new Error('unreadable'))
    const store = await restore({
      draft: imageDraft(),
      loadedMedia: new Map([['image:one', 'file:///durable.jpg']]),
      image: {getImageDimensions},
    })
    await flush()

    const failed = restoredImage(store)
    expect(failed).toMatchObject({
      uri: 'file:///durable.jpg',
      localRefPath: 'image:one',
      altText: 'image alt',
      upload: {state: 'failed', code: 'unreadable-media', retryable: false},
    })
    expect(store.getState().isDirty).toBe(false)
    store.destroy()
  })
})

function makeStore({
  image,
  video,
  initialState,
}: {
  image?: Partial<ImageUploadDependencies>
  video?: Partial<VideoUploadDependencies>
  initialState?: ThreadStoreInitialState
}) {
  return createTestStore({
    initialState,
    __uploadWorkers: realUploadWorkers({image, video}),
  })
}

function getMedia(
  store: ReturnType<typeof createThreadStore>,
  postId: string,
): PostMediaItem[] {
  const media = store.getState().posts[postId].attachments.media
  if (media?.state !== 'resolved') return []
  if (media.kind === 'images') return media.items
  if (media.kind === 'video' || media.kind === 'gif') return [media.item]
  return []
}

function probed(overrides: Partial<ImagePickerAsset> = {}): ImagePickerAsset {
  return {
    uri: 'file:///a.mp4',
    mimeType: 'video/mp4',
    width: 1920,
    height: 1080,
    duration: 2000,
    fileSize: 50_000_000,
    ...overrides,
  }
}

const compressed = {
  path: 'file:///compressed.jpg',
  width: 10,
  height: 10,
  mime: 'image/jpeg',
  size: 1,
}

const videoInput: AddMediaInput = {
  kind: 'video',
  uri: 'file:///a.mp4',
  width: 1920,
  height: 1080,
  mimeType: 'video/mp4',
}

describe('resolved source metadata ownership', () => {
  test('a retry of the same item reuses metadata instead of probing again', async () => {
    const getVideoMetadata = jest.fn(() => Promise.resolve(probed()))
    const compressVideo = jest
      .fn<VideoUploadDependencies['compressVideo']>()
      .mockRejectedValueOnce(new Error('compression failed'))
      .mockResolvedValue({uri: 'file:///c.mp4', size: 1, mimeType: 'video/mp4'})
    const uploadVideo = jest.fn(() => new Promise<never>(() => {}))
    const store = makeStore({
      video: {getVideoMetadata, compressVideo, uploadVideo},
    })
    const root = rootPostId(store)
    store.actions.addMedia(root, [videoInput])
    await flush()

    const [failed] = getMedia(store, root)
    expect(failed).toMatchObject({
      duration: 2000,
      fileSize: 50_000_000,
      upload: {state: 'failed', retryable: true},
    })
    store.actions.retryMediaUpload(root, failed.id)
    await flush()

    expect(getVideoMetadata).toHaveBeenCalledTimes(1)
    expect(compressVideo).toHaveBeenCalledTimes(2)
    expect(compressVideo.mock.calls[1][0]).toMatchObject({
      duration: 2000,
      fileSize: 50_000_000,
    })
    store.destroy()
  })

  test('initial media preparation does not dirty a restored composition', async () => {
    const store = makeStore({
      video: {
        getVideoMetadata: () => Promise.resolve(probed()),
        compressVideo: () => new Promise(() => {}),
      },
      initialState: {
        isDirty: false,
        posts: [
          {
            attachments: {
              media: {
                kind: 'video',
                item: {uri: 'file:///a.mp4', width: 1920, height: 1080},
              },
            },
          },
        ],
      },
    })
    await flush()

    expect(getMedia(store, rootPostId(store))[0]).toMatchObject({
      mimeType: 'video/mp4',
      duration: 2000,
    })
    expect(store.getState().isDirty).toBe(false)
    store.destroy()
  })

  test('a probe that settles after removal changes nothing and never compresses', async () => {
    const probe = deferred<ImagePickerAsset>()
    const compressVideo = jest.fn<VideoUploadDependencies['compressVideo']>()
    const store = makeStore({
      video: {getVideoMetadata: () => probe.promise, compressVideo},
    })
    const root = rootPostId(store)
    const {addedMediaIds} = store.actions.addMedia(root, [videoInput])!
    store.actions.removeMediaItem(root, addedMediaIds[0])
    const after = store.getState()

    probe.resolve(probed())
    await flush()

    expect(store.getState()).toBe(after)
    expect(compressVideo).not.toHaveBeenCalled()
    store.destroy()
  })

  test('a replaced source keeps its own metadata when the old probe settles late', async () => {
    const probes = [deferred<ImagePickerAsset>(), deferred<ImagePickerAsset>()]
    let call = 0
    const getVideoMetadata = jest.fn(() => probes[call++].promise)
    const compressVideo = jest.fn<VideoUploadDependencies['compressVideo']>(
      () => new Promise(() => {}),
    )
    const store = makeStore({video: {getVideoMetadata, compressVideo}})
    const root = rootPostId(store)
    store.actions.addMedia(root, [videoInput])
    store.actions.removeMediaAttachment(root)
    store.actions.addMedia(root, [{...videoInput, uri: 'file:///b.mp4'}])

    probes[1].resolve(probed({uri: 'file:///b.mp4', duration: 222}))
    await flush()
    probes[0].resolve(probed({duration: 111}))
    await flush()

    const [item] = getMedia(store, root)
    expect(item).toMatchObject({uri: 'file:///b.mp4', duration: 222})
    expect(compressVideo).toHaveBeenCalledTimes(1)
    expect(compressVideo.mock.calls[0][0]).toMatchObject({
      uri: 'file:///b.mp4',
    })
    store.destroy()
  })
})

describe('pasted and dropped sources through the store', () => {
  test('web: pasted data URIs keep their type and the image selection limit applies', async () => {
    mockIsWeb = true
    const getImageDimensions = jest.fn(() =>
      Promise.resolve({width: 50, height: 40}),
    )
    const compressImage = jest.fn(() => Promise.resolve(compressed))
    const store = makeStore({
      image: {
        getImageDimensions,
        compressImage,
        uploadBlob: () => new Promise(() => {}),
      },
    })
    const root = rootPostId(store)
    const pasted = Array.from(
      {length: 12},
      (_, i) => `data:image/png;base64,${i}`,
    )
    const inputs = pasted.flatMap(source => {
      const input = pastedMediaToInput({source})
      return input ? [input] : []
    })
    const {addedMediaIds} = store.actions.addMedia(root, inputs)!
    await flush()

    expect(addedMediaIds).toHaveLength(10)
    const items = getMedia(store, root)
    expect(items.map(item => item.kind === 'image' && item.mimeType)).toEqual(
      Array(10).fill('image/png'),
    )
    expect(getImageDimensions).toHaveBeenCalledTimes(10)
    expect(compressImage).toHaveBeenCalledTimes(10)
    store.destroy()
  })

  test('native: a pasted file URI is prepared as an image without a MIME guess', async () => {
    const getImageDimensions = jest.fn(() =>
      Promise.resolve({width: 50, height: 40}),
    )
    const compressImage = jest.fn(() => Promise.resolve(compressed))
    const uploadBlob = jest.fn<ImageUploadDependencies['uploadBlob']>(
      () => new Promise<never>(() => {}),
    )
    const store = makeStore({
      image: {getImageDimensions, compressImage, uploadBlob},
    })
    const root = rootPostId(store)
    const input = pastedMediaToInput({source: 'file:///tmp/pasted.webp'})!
    store.actions.addMedia(root, [input])
    await flush()

    expect(getMedia(store, root)[0]).toMatchObject({
      uri: 'file:///tmp/pasted.webp',
      width: 50,
      height: 40,
      mimeType: undefined,
    })
    expect(uploadBlob).toHaveBeenCalledWith(
      testUploadRuntime.pdsClient,
      'file:///compressed.jpg',
      'image/jpeg',
      expect.any(AbortSignal),
    )
    store.destroy()
  })
})

/*
 * A source whose dimension read rejects can never upload, so it fails as
 * non-retryable `unreadable-media`. Compression failures stay retryable.
 */

/** The web image loader rejects with a DOM `Event`, never an `Error`. */
const rejections: [string, () => unknown][] = [
  ['a non-Error value', () => ({type: 'error'})],
  ['an Error', () => new Error('Failed to load image')],
]

/** Media with no known dimensions, so the worker has to read them. */
const sources = [
  {
    name: 'image',
    media: {kind: 'image', uri: 'file:///broken.jpg', mimeType: 'image/jpeg'},
  },
  {
    name: 'GIF',
    media: {kind: 'video', uri: 'file:///broken.gif', mimeType: 'image/gif'},
  },
] as const

function setup({
  getImageDimensions,
  compressImageError,
}: {
  getImageDimensions: ImageUploadDependencies['getImageDimensions']
  compressImageError?: Error
}) {
  const compressImage = jest.fn<ImageUploadDependencies['compressImage']>(() =>
    compressImageError
      ? Promise.reject(compressImageError)
      : new Promise(() => {}),
  )
  const compressVideo = jest.fn()
  const uploadBlob = jest.fn()
  const uploadVideo = jest.fn()
  const store = createTestStore({
    __uploadWorkers: realUploadWorkers({
      image: {
        getImageDimensions,
        compressImage,
        uploadBlob: uploadBlob as ImageUploadDependencies['uploadBlob'],
      },
      video: {
        getImageDimensions,
        compressVideo:
          compressVideo as VideoUploadDependencies['compressVideo'],
        uploadVideo: uploadVideo as VideoUploadDependencies['uploadVideo'],
        getFileSize: () => Promise.resolve(1000),
      },
    }),
  })
  const postId = rootPostId(store)
  const upload = () => {
    const [item] = getMediaItems({
      media: store.getState().posts[postId].attachments.media,
    })
    if (!item || item.kind === 'gif') throw new Error('expected an upload')
    return item.upload
  }
  return {
    store,
    postId,
    upload,
    compressImage,
    compressVideo,
    uploadBlob,
    uploadVideo,
  }
}

describe('unreadable media', () => {
  describe.each(sources)('$name', ({media}) => {
    test.each(rejections)(
      'a dimension read rejecting with %s is a permanent failure',
      async (_case, rejection) => {
        const {
          store,
          postId,
          upload,
          compressImage,
          compressVideo,
          uploadBlob,
          uploadVideo,
        } = setup({
          getImageDimensions: jest
            .fn<ImageUploadDependencies['getImageDimensions']>()
            .mockRejectedValue(rejection()),
        })
        store.actions.addMedia(postId, [media])
        await flush()

        expect(upload()).toEqual({
          state: 'failed',
          code: 'unreadable-media',
          retryable: false,
        })
        for (const fake of [
          compressImage,
          compressVideo,
          uploadBlob,
          uploadVideo,
        ]) {
          expect(fake).not.toHaveBeenCalled()
        }
        expect(store.actions.retryAllFailedUploads()).toEqual({
          retriedMediaIds: [],
        })
        store.destroy()
      },
    )
  })

  test('a compression failure stays retryable', async () => {
    const {store, postId, upload} = setup({
      getImageDimensions: () => Promise.resolve({width: 10, height: 10}),
      compressImageError: new Error('out of memory'),
    })
    const {addedMediaIds} = store.actions.addMedia(postId, [sources[0].media])!
    await flush()

    expect(upload()).toMatchObject({state: 'failed', retryable: true})
    expect(store.actions.retryAllFailedUploads()).toEqual({
      retriedMediaIds: addedMediaIds,
    })
    store.destroy()
  })
})
