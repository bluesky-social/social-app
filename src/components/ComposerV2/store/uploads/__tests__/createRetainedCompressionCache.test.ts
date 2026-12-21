import {type BlobRef} from '@atproto/lex'
import {afterEach, describe, expect, jest, test} from '@jest/globals'

let mockIsWeb = false
let mockIsAndroid = false

jest.mock('#/env', () =>
  /* Getters keep the flags live; object spread would copy their values. */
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
import {UploadLimitError, VideoTooLargeError} from '#/lib/media/video/errors'
import {createVideoTelemetry} from '#/lib/media/video/telemetry'
import {type CompressedVideo} from '#/lib/media/video/types'
import {
  completedJobClient,
  createTestStore,
  deferred,
  fakeAnalytics,
  fakeUploadAttempt,
  fakeVideoDependencies,
  flush,
  realUploadWorkers,
  rootPostId,
  testUploadRuntime,
} from '#/components/ComposerV2/__tests__/testUtils'
import {type ThreadPlan} from '#/components/ComposerV2/planner'
import {getCaptionsReadiness} from '#/components/ComposerV2/store/captions'
import {getMediaItems} from '#/components/ComposerV2/store/media'
import {type PostMediaVideo} from '#/components/ComposerV2/store/types'
import {createRetainedCompressionCache} from '#/components/ComposerV2/store/uploads/createRetainedCompressionCache'
import {
  type CaptionUploadDependencies,
  startVideoUpload,
  type VideoUploadAttempt,
  type VideoUploadDependencies,
} from '#/components/ComposerV2/store/uploads/workers'

afterEach(() => {
  mockIsWeb = false
  mockIsAndroid = false
  jest.restoreAllMocks()
})

const video = {
  uri: 'file:///c.mp4',
  mimeType: 'video/mp4',
  size: 1,
} as CompressedVideo

describe('createRetainedCompressionCache', () => {
  test('lease returns the retained video, or undefined without one', () => {
    const cache = createRetainedCompressionCache()
    expect(cache.lease({mediaId: 'a'})).toBeUndefined()
    cache.retain({mediaId: 'a', video})
    expect(cache.lease({mediaId: 'a'})?.video).toBe(video)
  })

  test('release waits for active leases once retired', () => {
    const release = jest.fn()
    const cache = createRetainedCompressionCache()
    const first = cache.retain({mediaId: 'a', video, release})
    const second = cache.lease({mediaId: 'a'})!
    cache.retire({mediaId: 'a'})
    expect(release).not.toHaveBeenCalled()
    first.release()
    expect(release).not.toHaveBeenCalled()
    second.release()
    expect(release).toHaveBeenCalledTimes(1)
  })

  test('does not offer a retired entry to later readers', () => {
    const cache = createRetainedCompressionCache()
    cache.retain({mediaId: 'a', video}).release()
    cache.retire({mediaId: 'a'})
    expect(cache.lease({mediaId: 'a'})).toBeUndefined()
  })

  test('lease release is idempotent', () => {
    const release = jest.fn()
    const cache = createRetainedCompressionCache()
    const held = cache.retain({mediaId: 'a', video, release})
    const other = cache.lease({mediaId: 'a'})!
    held.release()
    held.release()
    cache.retire({mediaId: 'a'})
    /* A double release must not drop the other reader's hold. */
    expect(release).not.toHaveBeenCalled()
    other.release()
    other.release()
    expect(release).toHaveBeenCalledTimes(1)
  })

  test('swallows cleanup errors', () => {
    const cache = createRetainedCompressionCache()
    const lease = cache.retain({
      mediaId: 'a',
      video,
      release: () => {
        throw new Error('disk')
      },
    })
    cache.retire({mediaId: 'a'})
    expect(() => lease.release()).not.toThrow()
  })

  test('retaining again retires the earlier entry', () => {
    const release = jest.fn()
    const cache = createRetainedCompressionCache()
    cache.retain({mediaId: 'a', video, release}).release()
    cache.retain({mediaId: 'a', video})
    expect(release).toHaveBeenCalledTimes(1)
  })

  test('invalidate retires only the leased entry', () => {
    const release = jest.fn()
    const cache = createRetainedCompressionCache()
    const old = cache.retain({mediaId: 'a', video, release})
    old.release()
    const fresh = cache.retain({mediaId: 'a', video})
    old.invalidate()
    expect(cache.lease({mediaId: 'a'})?.video).toBe(video)
    fresh.invalidate()
    expect(cache.lease({mediaId: 'a'})).toBeUndefined()
  })

  test('clear releases unleased entries and defers leased ones', () => {
    const idle = jest.fn()
    const busy = jest.fn()
    const cache = createRetainedCompressionCache()
    cache.retain({mediaId: 'idle', video, release: idle}).release()
    const lease = cache.retain({mediaId: 'busy', video, release: busy})
    cache.clear()
    expect(idle).toHaveBeenCalledTimes(1)
    expect(busy).not.toHaveBeenCalled()
    expect(cache.lease({mediaId: 'busy'})).toBeUndefined()
    lease.release()
    expect(busy).toHaveBeenCalledTimes(1)
  })
})

/*
 * Reuse of a completed compression result, and of a processed video blob while
 * captions upload. The real video worker and telemetry run with fake platform
 * dependencies; nothing reaches the network.
 */

const videoBlob = {
  $type: 'blob',
  ref: {$link: 'video'},
  mimeType: 'video/mp4',
  size: 1,
} as unknown as BlobRef

const captionBlob = (name: string) =>
  ({
    $type: 'blob',
    ref: {$link: name},
    mimeType: 'text/vtt',
    size: 1,
  }) as unknown as BlobRef

const source = {
  uri: 'file:///tmp/a.mp4',
  width: 1920,
  height: 1080,
  mimeType: 'video/mp4',
  fileSize: 2048,
  duration: 3,
}

const compressed: CompressedVideo = {
  uri: 'file:///tmp/a-compressed.mp4',
  size: 1024,
  mimeType: 'video/mp4',
}

const completedJob = {
  state: 'JOB_STATE_COMPLETED',
  jobId: 'job-1',
  blob: videoBlob,
} as never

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

/** Native file stat that reports every file as present at the given size. */
function presentFile(size = compressed.size) {
  return jest.fn<VideoUploadDependencies['getFileSize']>(() =>
    Promise.resolve(size),
  )
}

function makeStore(
  video: Partial<VideoUploadDependencies> = {},
  caption: Partial<CaptionUploadDependencies> = {},
) {
  const {metric, analytics} = fakeAnalytics()
  const getVideoMetadata = jest.fn<VideoUploadDependencies['getVideoMetadata']>(
    () => Promise.resolve(source),
  )
  /* Overrides must be mocks so tests can inspect the worker's calls. */
  const compressVideo = (video.compressVideo ??
    jest.fn<VideoUploadDependencies['compressVideo']>(() =>
      Promise.resolve(compressed),
    )) as jest.MockedFunction<VideoUploadDependencies['compressVideo']>
  const uploadVideo = (video.uploadVideo ??
    jest.fn<VideoUploadDependencies['uploadVideo']>(() =>
      Promise.resolve(completedJob),
    )) as jest.MockedFunction<VideoUploadDependencies['uploadVideo']>
  const store = createTestStore({
    analytics,
    __uploadWorkers: realUploadWorkers({
      video: {
        createVideoTelemetry,
        getVideoMetadata,
        getFileSize: presentFile(),
        createVideoServiceClient: completedJobClient({blob: videoBlob}),
        ...video,
        compressVideo,
        uploadVideo,
      },
      caption,
    }),
  })
  const postId = rootPostId(store)
  return {
    store,
    postId,
    getVideoMetadata,
    compressVideo,
    uploadVideo,
    events: () => metric.mock.calls.map(([event]) => event as string),
    payloads: (event: string) =>
      metric.mock.calls.filter(([name]) => name === event).map(call => call[1]),
    addVideo({
      captions,
      restored = false,
    }: {
      captions?: Array<{lang: string; content: string}>
      restored?: boolean
    } = {}) {
      const input = {
        kind: 'video' as const,
        uri: source.uri,
        captions,
        ...(restored && {mimeType: 'video/mp4', localRefPath: 'draft-video'}),
      }
      return store.actions.addMedia(postId, [input])!.addedMediaIds[0]
    },
    video(mediaId: string) {
      return getMediaItems({
        media: store.getState().posts[postId].attachments.media,
      }).find(item => item.id === mediaId) as PostMediaVideo
    },
    retry(mediaId: string) {
      store.actions.retryMediaUpload(postId, mediaId)
    },
  }
}

const failThenComplete = () =>
  jest
    .fn<VideoUploadDependencies['uploadVideo']>()
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValue(completedJob)

/** A plan whose only post record carries `embed`, as a write would. */
function planEmbedding({postId}: {postId: string}): ThreadPlan {
  return {
    posts: [
      {
        postId,
        record: {embed: {$type: 'app.bsky.embed.video', video: videoBlob}},
      },
    ],
  } as unknown as ThreadPlan
}

describe('compression reuse after an upload failure', () => {
  test('a retry uploads the same compressed result without compressing again', async () => {
    const h = makeStore({uploadVideo: failThenComplete()})
    const mediaId = h.addVideo()
    await flush()
    expect(h.video(mediaId).upload).toMatchObject({
      state: 'failed',
      retryable: true,
    })
    const firstEvents = h.events().length
    const [first] = h.payloads('video:upload:picked') as Array<{
      uploadId: string
    }>

    h.retry(mediaId)
    await flush()

    expect(h.video(mediaId).upload.state).toBe('uploaded')
    expect(h.compressVideo).toHaveBeenCalledTimes(1)
    expect(h.getVideoMetadata).toHaveBeenCalledTimes(1)
    expect(h.uploadVideo).toHaveBeenCalledTimes(2)
    expect(h.uploadVideo.mock.calls[1][0].video).toBe(
      h.uploadVideo.mock.calls[0][0].video,
    )
    /* A linked new attempt with real transfer events, but no fake compression. */
    expect(h.events().slice(firstEvents)).toEqual([
      'video:upload:picked',
      'video:upload:restarted',
      'video:upload:uploadStarted',
      'video:upload:uploadCompleted',
      'video:upload:processingStarted',
      'video:upload:processingCompleted',
    ])
    const [restarted] = h.payloads('video:upload:restarted') as Array<{
      uploadId: string
      reason: string
      previousUploadId: string
    }>
    expect(restarted).toMatchObject({
      reason: 'retry',
      previousUploadId: first.uploadId,
    })
    expect(restarted.uploadId).not.toBe(first.uploadId)
    expect(h.payloads('video:upload:uploadStarted')[1]).toMatchObject({
      bytes: compressed.size,
    })

    /* Publication is attributed to the attempt that uploaded the blob. */
    h.store.reportPublished({plan: planEmbedding({postId: h.postId})})
    expect(h.payloads('video:upload:published')).toEqual([
      expect.objectContaining({uploadId: restarted.uploadId}),
    ])
    h.store.destroy()
  })

  test('a failure while processing the job is retried from the same output', async () => {
    const uploadVideo = jest
      .fn<VideoUploadDependencies['uploadVideo']>()
      .mockResolvedValueOnce({
        state: 'JOB_STATE_FAILED',
        jobId: 'job-1',
        error: 'bad video',
      } as never)
      .mockResolvedValue(completedJob)
    const h = makeStore({uploadVideo})
    const mediaId = h.addVideo()
    await flush()
    expect(h.video(mediaId).upload.state).toBe('failed')

    h.retry(mediaId)
    await flush()

    expect(h.video(mediaId).upload.state).toBe('uploaded')
    expect(h.compressVideo).toHaveBeenCalledTimes(1)
    h.store.destroy()
  })

  test('an upload limit can be retried right away from the same output', async () => {
    const uploadVideo = jest
      .fn<VideoUploadDependencies['uploadVideo']>()
      .mockRejectedValueOnce(new UploadLimitError('Come back tomorrow.'))
      .mockResolvedValue(completedJob)
    const h = makeStore({uploadVideo})
    const mediaId = h.addVideo()
    await flush()
    expect(h.video(mediaId).upload).toMatchObject({
      state: 'failed',
      code: 'video-upload-limit',
      retryable: true,
      detail: 'Come back tomorrow.',
    })

    h.retry(mediaId)
    await flush()

    expect(h.video(mediaId).upload.state).toBe('uploaded')
    expect(h.compressVideo).toHaveBeenCalledTimes(1)
    h.store.destroy()
  })

  test('web keeps the compressed bytes out of state and uploads them intact on retry', async () => {
    mockIsWeb = true
    /* A URI-only web source is fetched into a File before probing. */
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      blob: () => Promise.resolve(new Blob(['video'], {type: 'video/mp4'})),
    } as Response)
    const bytes = new Uint8Array([1, 2, 3]).buffer
    const output: CompressedVideo = {
      uri: 'blob:original',
      size: bytes.byteLength,
      mimeType: 'video/mp4',
      bytes,
      passthroughReason: 'below-byte-threshold',
    }
    const getFileSize = presentFile()
    const h = makeStore({
      compressVideo: jest.fn(() => Promise.resolve(output)),
      getFileSize,
      uploadVideo: failThenComplete(),
    })
    const mediaId = h.addVideo()
    await flush()
    h.retry(mediaId)
    await flush()

    expect(h.video(mediaId).upload.state).toBe('uploaded')
    const retried = h.uploadVideo.mock.calls[1][0].video
    expect(retried).toBe(output)
    expect(retried.bytes).toBe(bytes)
    expect(retried.passthroughReason).toBe('below-byte-threshold')
    /* Bytes live in memory, so there is no file to stat. */
    expect(getFileSize).not.toHaveBeenCalled()
    expect(h.video(mediaId).prepared).not.toHaveProperty('bytes')
    expect(h.video(mediaId).prepared).not.toHaveProperty('uri')
    expect(h.video(mediaId).prepared).toMatchObject({
      size: bytes.byteLength,
      mimeType: 'video/mp4',
      width: 1920,
      height: 1080,
      aspectRatio: {width: 1920, height: 1080},
    })
    h.store.destroy()
  })

  test('native output that is gone falls back to one new compression', async () => {
    const getFileSize = jest
      .fn<VideoUploadDependencies['getFileSize']>()
      .mockRejectedValueOnce(new Error('missing'))
      .mockResolvedValue(compressed.size)
    const fresh = {...compressed, uri: 'file:///tmp/b-compressed.mp4'}
    const compressVideo = jest
      .fn<VideoUploadDependencies['compressVideo']>()
      .mockResolvedValueOnce(compressed)
      .mockResolvedValue(fresh)
    const uploadVideo = jest
      .fn<VideoUploadDependencies['uploadVideo']>()
      .mockRejectedValueOnce(new Error('network'))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(completedJob)
    const h = makeStore({getFileSize, compressVideo, uploadVideo})
    const mediaId = h.addVideo()
    await flush()

    h.retry(mediaId)
    await flush()
    expect(compressVideo).toHaveBeenCalledTimes(2)
    expect(uploadVideo.mock.calls[1][0].video).toBe(fresh)
    expect(h.video(mediaId).upload.state).toBe('failed')

    /* The fresh result replaced the stale entry, so the next retry reuses it. */
    h.retry(mediaId)
    await flush()
    expect(compressVideo).toHaveBeenCalledTimes(2)
    expect(uploadVideo.mock.calls[2][0].video).toBe(fresh)
    expect(h.video(mediaId).upload.state).toBe('uploaded')
    h.store.destroy()
  })

  test('native output whose size changed is not reused', async () => {
    const h = makeStore({
      getFileSize: presentFile(compressed.size - 1),
      uploadVideo: failThenComplete(),
    })
    const mediaId = h.addVideo()
    await flush()
    h.retry(mediaId)
    await flush()

    expect(h.compressVideo).toHaveBeenCalledTimes(2)
    expect(h.video(mediaId).upload.state).toBe('uploaded')
    h.store.destroy()
  })

  test('a failed compression is not retained', async () => {
    const compressVideo = jest
      .fn<VideoUploadDependencies['compressVideo']>()
      .mockRejectedValueOnce(new Error('compress failed'))
      .mockResolvedValue(compressed)
    const h = makeStore({compressVideo})
    const mediaId = h.addVideo()
    await flush()
    expect(h.video(mediaId).upload.state).toBe('failed')

    h.retry(mediaId)
    await flush()

    expect(compressVideo).toHaveBeenCalledTimes(2)
    expect(h.video(mediaId).upload.state).toBe('uploaded')
    h.store.destroy()
  })

  test('an oversized output is never uploaded', async () => {
    const h = makeStore({
      compressVideo: jest.fn(() =>
        Promise.resolve({...compressed, size: Number.MAX_SAFE_INTEGER}),
      ),
    })
    const mediaId = h.addVideo()
    await flush()

    expect(h.video(mediaId).upload).toMatchObject({
      state: 'failed',
      retryable: false,
    })
    expect(h.uploadVideo).not.toHaveBeenCalled()
    h.store.destroy()
  })

  test('a reused output is validated before upload too', async () => {
    const uploadVideo = jest.fn<VideoUploadDependencies['uploadVideo']>()
    const reportFailure = jest.fn<VideoUploadAttempt['reportFailure']>()
    const release = jest.fn()
    /* Web output is in memory, so no file stat is needed to reuse it. */
    mockIsWeb = true
    startVideoUpload({
      ...testUploadRuntime,
      ...fakeVideoDependencies({createVideoTelemetry, uploadVideo}),
      metric: jest.fn(),
      media: {
        kind: 'video',
        id: 'media',
        postId: 'post',
        uri: source.uri,
        altText: '',
        captions: [],
        captionUploads: [],
        upload: {state: 'pending'},
      },
      attempt: fakeUploadAttempt({
        reportFailure,
        acquireCompressedVideo: () => ({
          video: {...compressed, size: Number.MAX_SAFE_INTEGER},
          invalidate: jest.fn(),
          release,
        }),
      }),
    })
    await flush()

    expect(uploadVideo).not.toHaveBeenCalled()
    expect(reportFailure).toHaveBeenLastCalledWith({
      status: expect.objectContaining({state: 'failed'}),
      diagnostic: expect.objectContaining({
        cause: expect.any(VideoTooLargeError),
      }),
    })
    expect(release).toHaveBeenCalledTimes(1)
  })

  test('a caption edit mid-compression keeps the compression running', async () => {
    const pending = deferred<CompressedVideo>()
    const compressVideo = jest
      .fn<VideoUploadDependencies['compressVideo']>()
      .mockReturnValue(pending.promise)
    const h = makeStore(
      {compressVideo},
      {uploadBlob: () => Promise.resolve({blob: captionBlob('en')})},
    )
    const mediaId = h.addVideo()
    await flush()

    h.store.actions.setVideoCaptions(h.postId, mediaId, [
      {lang: 'en', content: 'WEBVTT'},
    ])
    await flush()
    pending.resolve({...compressed, uri: 'file:///tmp/only.mp4'})
    await flush()

    expect(compressVideo).toHaveBeenCalledTimes(1)
    expect(h.uploadVideo).toHaveBeenCalledTimes(1)
    expect(h.uploadVideo.mock.calls[0][0].video.uri).toBe(
      'file:///tmp/only.mp4',
    )
    expect(h.video(mediaId).upload.state).toBe('uploaded')
    h.store.destroy()
  })

  test('a caption edit mid-upload keeps the upload running', async () => {
    const uploadVideo = pendingUntilAborted()
    const h = makeStore(
      {uploadVideo},
      {uploadBlob: () => Promise.resolve({blob: captionBlob('en')})},
    )
    const mediaId = h.addVideo()
    await flush()

    h.store.actions.setVideoCaptions(h.postId, mediaId, [
      {lang: 'en', content: 'WEBVTT'},
    ])
    await flush()

    expect(h.compressVideo).toHaveBeenCalledTimes(1)
    expect(uploadVideo).toHaveBeenCalledTimes(1)
    expect(uploadVideo.mock.calls[0][0].signal.aborted).toBe(false)
    h.store.destroy()
  })

  test('alt text edits do not disturb reuse', async () => {
    const h = makeStore({uploadVideo: failThenComplete()})
    const mediaId = h.addVideo()
    await flush()
    h.store.actions.setMediaAltText(h.postId, mediaId, 'a video')
    h.retry(mediaId)
    await flush()

    expect(h.compressVideo).toHaveBeenCalledTimes(1)
    expect(h.video(mediaId).upload.state).toBe('uploaded')
    h.store.destroy()
  })

  test('removing the video and adding it again compresses the new item', async () => {
    const h = makeStore({uploadVideo: failThenComplete()})
    const first = h.addVideo()
    await flush()
    h.store.actions.removeMediaItem(h.postId, first)
    const second = h.addVideo()
    await flush()

    expect(h.compressVideo).toHaveBeenCalledTimes(2)
    expect(h.video(second).upload.state).toBe('uploaded')
    h.store.destroy()
  })

  test('a failed caption leaves the video uploaded, and its retry uploads only the caption', async () => {
    const uploadBlob = jest
      .fn<CaptionUploadDependencies['uploadBlob']>()
      .mockRejectedValueOnce(new Error('caption failed'))
      .mockResolvedValue({blob: captionBlob('en')})
    const h = makeStore({}, {uploadBlob})
    const mediaId = h.addVideo({captions: [{lang: 'en', content: 'WEBVTT'}]})
    await flush()
    expect(h.video(mediaId).upload.state).toBe('uploaded')
    expect(getCaptionsReadiness({item: h.video(mediaId)}).state).toBe('failed')

    h.retry(mediaId)
    await flush()

    expect(getCaptionsReadiness({item: h.video(mediaId)}).state).toBe('ready')
    expect(h.compressVideo).toHaveBeenCalledTimes(1)
    expect(h.uploadVideo).toHaveBeenCalledTimes(1)
    expect(uploadBlob).toHaveBeenCalledTimes(2)
    h.store.destroy()
  })
})

describe('android: restored passthrough copies', () => {
  /** The compressor returns its input unchanged, so output aliases the copy. */
  const passthrough = () =>
    jest.fn<VideoUploadDependencies['compressVideo']>(asset =>
      Promise.resolve({
        uri: asset.uri,
        size: 1024,
        mimeType: 'video/mp4',
        passthroughReason: 'below-byte-threshold',
      }),
    )

  test('a retry reads the same copy and releases it once the blob supersedes it', async () => {
    mockIsAndroid = true
    const {copyVideoToCache, released} = fakeCopy()
    const compressVideo = passthrough()
    const h = makeStore({
      copyVideoToCache,
      compressVideo,
      uploadVideo: failThenComplete(),
    })
    const mediaId = h.addVideo({restored: true})
    await flush()
    expect(h.video(mediaId).upload.state).toBe('failed')
    /* The failed attempt is over, but the retained result still needs the copy. */
    expect(released).toEqual([])

    h.retry(mediaId)
    await flush()

    expect(h.video(mediaId).upload.state).toBe('uploaded')
    expect(copyVideoToCache).toHaveBeenCalledTimes(1)
    expect(compressVideo).toHaveBeenCalledTimes(1)
    expect(h.uploadVideo.mock.calls[1][0].video.uri).toBe(
      'file:///cache/copy-1.mp4',
    )
    expect(released).toEqual(['file:///cache/copy-1.mp4'])
    expect(h.video(mediaId).uri).toBe(source.uri)
    h.store.destroy()
    expect(released).toEqual(['file:///cache/copy-1.mp4'])
  })

  test('a compression failure releases its copy and a retry makes a new one', async () => {
    mockIsAndroid = true
    const {copyVideoToCache, released} = fakeCopy()
    const compressVideo = passthrough().mockRejectedValueOnce(
      new Error('compress failed'),
    )
    const h = makeStore({copyVideoToCache, compressVideo})
    const mediaId = h.addVideo({restored: true})
    await flush()
    expect(released).toEqual(['file:///cache/copy-1.mp4'])

    h.retry(mediaId)
    await flush()

    expect(copyVideoToCache).toHaveBeenCalledTimes(2)
    expect(h.video(mediaId).upload.state).toBe('uploaded')
    expect(released).toEqual([
      'file:///cache/copy-1.mp4',
      'file:///cache/copy-2.mp4',
    ])
    h.store.destroy()
  })

  test('a cached copy that went missing is released once and replaced', async () => {
    mockIsAndroid = true
    const {copyVideoToCache, released} = fakeCopy()
    const getFileSize = jest
      .fn<VideoUploadDependencies['getFileSize']>()
      .mockRejectedValueOnce(new Error('missing'))
      .mockResolvedValue(1024)
    const h = makeStore({
      copyVideoToCache,
      compressVideo: passthrough(),
      getFileSize,
      uploadVideo: failThenComplete(),
    })
    const mediaId = h.addVideo({restored: true})
    await flush()
    h.retry(mediaId)
    await flush()

    expect(copyVideoToCache).toHaveBeenCalledTimes(2)
    expect(h.compressVideo).toHaveBeenCalledTimes(2)
    expect(h.uploadVideo.mock.calls[1][0].video.uri).toBe(
      'file:///cache/copy-2.mp4',
    )
    expect(h.video(mediaId).upload.state).toBe('uploaded')
    expect(released).toEqual([
      'file:///cache/copy-1.mp4',
      'file:///cache/copy-2.mp4',
    ])
    h.store.destroy()
  })

  test('an encoded output is retained without keeping the source copy', async () => {
    mockIsAndroid = true
    const {copyVideoToCache, released} = fakeCopy()
    const h = makeStore({copyVideoToCache, uploadVideo: failThenComplete()})
    const mediaId = h.addVideo({restored: true})
    await flush()
    expect(released).toEqual(['file:///cache/copy-1.mp4'])

    h.retry(mediaId)
    await flush()

    expect(copyVideoToCache).toHaveBeenCalledTimes(1)
    expect(h.compressVideo).toHaveBeenCalledTimes(1)
    expect(h.video(mediaId).upload.state).toBe('uploaded')
    h.store.destroy()
  })

  test.each([
    {
      action: 'removing the video',
      remove: (h: ReturnType<typeof makeStore>, mediaId: string) =>
        h.store.actions.removeMediaItem(h.postId, mediaId),
    },
    {
      action: 'clearing the attachment',
      remove: (h: ReturnType<typeof makeStore>) =>
        h.store.actions.removeMediaAttachment(h.postId),
    },
    {
      action: 'removing its post',
      remove: (h: ReturnType<typeof makeStore>) => {
        h.store.actions.addPost('after', h.postId)
        h.store.actions.removePost(h.postId)
      },
    },
    {
      action: 'destroying the store',
      remove: (h: ReturnType<typeof makeStore>) => h.store.destroy(),
    },
  ])('$action releases a retained copy', async ({remove}) => {
    mockIsAndroid = true
    const {copyVideoToCache, released} = fakeCopy()
    const h = makeStore({
      copyVideoToCache,
      compressVideo: passthrough(),
      uploadVideo: pendingUntilAborted(),
    })
    const mediaId = h.addVideo({restored: true})
    await flush()
    expect(released).toEqual([])

    remove(h, mediaId)
    await flush()

    expect(released).toEqual(['file:///cache/copy-1.mp4'])
    h.store.destroy()
  })
})

describe('caption edits during a video upload', () => {
  /* Fresh mocks per test, so call counts do not leak between cases. */
  const polled = () => ({
    uploadVideo: jest.fn<VideoUploadDependencies['uploadVideo']>(() =>
      Promise.resolve({state: 'JOB_STATE_ENCODING', jobId: 'job-1'} as never),
    ),
    createVideoServiceClient: completedJobClient({blob: videoBlob}),
    sleep: () => Promise.resolve(),
  })

  test.each([
    {handoff: 'an immediately completed job', video: () => ({})},
    {handoff: 'a polled job', video: polled},
  ])(
    'keep the one video upload and its telemetry ($handoff)',
    async ({video}) => {
      const first = deferred<{blob: BlobRef}>()
      const uploadBlob = jest
        .fn<CaptionUploadDependencies['uploadBlob']>()
        .mockReturnValueOnce(first.promise)
        .mockResolvedValue({blob: captionBlob('edited')})
      const h = makeStore(video(), {uploadBlob})
      const mediaId = h.addVideo({captions: [{lang: 'en', content: 'old'}]})
      h.store.actions.setVideoCaptions(h.postId, mediaId, [
        {lang: 'en', content: 'new'},
      ])
      await flush()

      /* The old caption request finishes late and must not be used. */
      first.resolve({blob: captionBlob('stale')})
      await flush()

      expect(h.compressVideo).toHaveBeenCalledTimes(1)
      expect(h.uploadVideo).toHaveBeenCalledTimes(1)
      expect(uploadBlob).toHaveBeenCalledTimes(2)
      const item = h.video(mediaId)
      expect(item.upload).toEqual({state: 'uploaded', blob: videoBlob})
      expect(getCaptionsReadiness({item})).toEqual({
        state: 'ready',
        captions: [{lang: 'en', file: captionBlob('edited')}],
      })

      /* One video funnel, published under the attempt that uploaded it. */
      expect(h.payloads('video:upload:picked')).toHaveLength(1)
      expect(h.payloads('video:upload:restarted')).toHaveLength(0)
      const [picked] = h.payloads('video:upload:picked') as Array<{
        uploadId: string
      }>
      h.store.reportPublished({plan: planEmbedding({postId: h.postId})})
      expect(h.payloads('video:upload:published')).toEqual([
        expect.objectContaining({uploadId: picked.uploadId}),
      ])
      h.store.destroy()
    },
  )

  test('a caption failure reports through the video telemetry', async () => {
    const upload = deferred<{blob: BlobRef}>()
    const h = makeStore({}, {uploadBlob: () => upload.promise})
    h.addVideo({captions: [{lang: 'en', content: 'WEBVTT'}]})
    await flush()
    upload.reject(new Error('caption failed'))
    await flush()

    const [picked] = h.payloads('video:upload:picked') as Array<{
      uploadId: string
    }>
    expect(h.payloads('video:upload:captionsFailed')).toEqual([
      expect.objectContaining({uploadId: picked.uploadId}),
    ])
    h.store.destroy()
  })
})
