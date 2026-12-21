import {type BlobRef} from '@atproto/lex'
import {afterEach, describe, expect, jest, test} from '@jest/globals'

let mockIsAndroid = false

jest.mock('#/env', () =>
  /* A getter keeps the flag live; object spread would copy its value. */
  Object.defineProperties(
    {...jest.requireActual<object>('#/env')},
    {IS_ANDROID: {get: () => mockIsAndroid}},
  ),
)
/* Avoid loading the UI module chain through the real link resolver. */
jest.mock('#/lib/api/resolve')

import {
  createVideoTelemetry,
  type VideoTelemetry,
} from '#/lib/media/video/telemetry'
import {type CompressedVideo} from '#/lib/media/video/types'
import {
  completedJobClient,
  createTestStore,
  deferred,
  fakeAnalytics,
  flush,
  noopVideoTelemetry,
  realUploadWorkers,
  rootPostId,
  testUploadRuntime,
} from '#/components/ComposerV2/__tests__/testUtils'
import {type ThreadPlan} from '#/components/ComposerV2/planner'
import {getMediaItems} from '#/components/ComposerV2/store/media'
import {
  type PostMediaImage,
  type PostMediaVideo,
} from '#/components/ComposerV2/store/types'
import {
  createUploadService,
  type UploadUpdate,
} from '#/components/ComposerV2/store/uploads/service'
import {
  type CaptionUploadAttempt,
  type CaptionUploadDependencies,
  type ImageUploadAttempt,
  type UploadTask,
  type VideoUploadAttempt,
  type VideoUploadDependencies,
} from '#/components/ComposerV2/store/uploads/workers'

afterEach(() => {
  mockIsAndroid = false
})

type Started = {
  media: PostMediaImage | PostMediaVideo
  attempt: ImageUploadAttempt & VideoUploadAttempt
  restart?: {reason: string; previousUploadId?: string}
  cancel: jest.Mock<UploadTask['cancel']>
}

type StartedCaption = {
  caption: {lang: string; content: string}
  attempt: CaptionUploadAttempt
  cancel: jest.Mock<UploadTask['cancel']>
}

const blob = {$type: 'blob'} as unknown as BlobRef
const video = {
  uri: 'file:///c.mp4',
  mimeType: 'video/mp4',
  size: 1,
} as CompressedVideo

function image({id = 'img'}: {id?: string} = {}) {
  return {
    kind: 'image',
    id,
    postId: 'post',
    uri: 'file:///a.jpg',
    altText: '',
    upload: {state: 'pending'},
  } as unknown as PostMediaImage
}

function videoItem({id = 'vid'}: {id?: string} = {}) {
  return {
    kind: 'video',
    id,
    postId: 'post',
    uri: 'file:///a.mp4',
    altText: '',
    captions: [],
    captionUploads: [],
    upload: {state: 'pending'},
  } as unknown as PostMediaVideo
}

function telemetry(uploadId: string) {
  return {
    ...noopVideoTelemetry(),
    uploadId,
    published: jest.fn(),
  } as VideoTelemetry & {published: jest.Mock}
}

function planVideoEmbedding(): ThreadPlan {
  return planEmbedding({
    postId: 'post',
    embed: {$type: 'app.bsky.embed.video', video: blob},
  })
}

/** Fake workers that record every start and let a test drive the attempt. */
function makeUploads({
  onStart,
  onUpdate,
}: {
  onStart?: (started: Started) => void
  onUpdate?: (update: UploadUpdate) => void
} = {}) {
  const started: Started[] = []
  const captions: StartedCaption[] = []
  const updates: UploadUpdate[] = []
  const {metric} = fakeAnalytics()
  const start = (options: Omit<Started, 'cancel'>) => {
    const entry = {...options, cancel: jest.fn<UploadTask['cancel']>()}
    started.push(entry)
    onStart?.(entry)
    return {cancel: entry.cancel}
  }
  const uploads = createUploadService({
    ...testUploadRuntime,
    metric,
    onUpdate: update => {
      updates.push(update)
      onUpdate?.(update)
    },
    __uploadWorkers: {
      startImageUpload: start as never,
      startVideoUpload: start,
      startCaptionUpload: options => {
        const entry = {...options, cancel: jest.fn<UploadTask['cancel']>()}
        captions.push(entry)
        return {cancel: entry.cancel}
      },
    },
  })
  return {uploads, started, captions, updates, metric}
}

const uploading = {state: 'uploading', progress: 0.5} as const
const retryableFailure = {
  status: {state: 'failed', code: 'network', retryable: true},
  diagnostic: {kind: 'operational', cause: undefined},
} as const
const finalFailure = {
  status: {state: 'failed', code: 'video-rejected', retryable: false},
  diagnostic: {kind: 'validation', cause: undefined},
} as const

describe('start', () => {
  test('is idempotent while an attempt for the id is running', () => {
    const {uploads, started} = makeUploads()
    uploads.start({postId: 'post', item: image()})
    uploads.start({postId: 'post', item: image()})
    expect(started).toHaveLength(1)
  })

  test('forwards a status from the current attempt', () => {
    const {uploads, started, updates} = makeUploads()
    uploads.start({postId: 'post', item: image()})
    started[0].attempt.reportStatus({status: uploading})
    expect(updates).toEqual([
      {type: 'status', postId: 'post', mediaId: 'img', status: uploading},
    ])
  })

  test('a reentrant cancel during a synchronous first report reaches the handle', () => {
    const {uploads, started} = makeUploads({
      onStart: ({attempt}) => attempt.reportStatus({status: uploading}),
      onUpdate: () => uploads.cancel({mediaId: 'img', abandoned: 'removed'}),
    })
    uploads.start({postId: 'post', item: image()})
    expect(started[0].cancel).toHaveBeenCalledTimes(1)
    expect(started[0].cancel).toHaveBeenCalledWith({abandoned: 'removed'})
  })

  test('emits start-failed and rethrows when the worker throws', () => {
    const cause = new Error('boom')
    const {uploads, updates} = makeUploads({
      onStart: () => {
        throw cause
      },
    })
    expect(() => uploads.start({postId: 'post', item: image()})).toThrow(cause)
    expect(updates).toEqual([
      {type: 'start-failed', postId: 'post', mediaId: 'img', cause},
    ])
  })

  test('a failed start frees the id', () => {
    let fail = true
    const {uploads, started} = makeUploads({
      onStart: () => {
        if (fail) throw new Error('boom')
      },
    })
    expect(() => uploads.start({postId: 'post', item: image()})).toThrow()
    fail = false
    uploads.start({postId: 'post', item: image()})
    expect(started).toHaveLength(2)
  })

  test('skips start-failed, but still rethrows, when the attempt is no longer current', () => {
    const cause = new Error('boom')
    const {uploads, updates} = makeUploads({
      onStart: () => {
        uploads.cancel({mediaId: 'img'})
        throw cause
      },
    })
    expect(() => uploads.start({postId: 'post', item: image()})).toThrow(cause)
    expect(updates).toEqual([])
  })
})

describe('dropped updates', () => {
  const calls: Array<[string, (attempt: Started['attempt']) => void]> = [
    ['status', a => a.reportStatus({status: uploading})],
    ['failure', a => a.reportFailure(retryableFailure)],
    ['source metadata', a => a.setSourceMetadata({metadata: {}})],
    [
      'compression result',
      a => a.setCompressionResult({prepared: {} as never}),
    ],
    [
      'video telemetry',
      a => a.setVideoTelemetry({telemetry: telemetry('t'), blob}),
    ],
  ]

  const retires: Array<
    [string, (uploads: ReturnType<typeof makeUploads>['uploads']) => void]
  > = [
    ['cancel', u => u.cancel({mediaId: 'vid'})],
    ['forget', u => u.forget({mediaId: 'vid'})],
    ['destroy', u => u.destroy()],
  ]

  describe.each(retires)('after %s', (_name, retire) => {
    test.each(calls)('drops %s', (_call, call) => {
      const {uploads, started, updates} = makeUploads()
      uploads.start({postId: 'post', item: videoItem()})
      retire(uploads)
      call(started[0].attempt)
      expect(updates).toEqual([])
    })
  })

  test.each(calls)('drops %s from a replaced attempt', (_call, call) => {
    const {uploads, started, updates} = makeUploads()
    uploads.start({postId: 'post', item: videoItem()})
    uploads.cancel({mediaId: 'vid'})
    uploads.start({postId: 'post', item: videoItem()})
    call(started[0].attempt)
    expect(updates).toEqual([])
    started[1].attempt.reportStatus({status: uploading})
    expect(updates).toHaveLength(1)
  })
})

describe('terminal outcomes', () => {
  test.each([
    [
      'uploaded',
      (a: Started['attempt']) =>
        a.reportStatus({status: {state: 'uploaded', blob}}),
    ],
    [
      'a retryable failure',
      (a: Started['attempt']) => a.reportFailure(retryableFailure),
    ],
    [
      'a final failure',
      (a: Started['attempt']) => a.reportFailure(finalFailure),
    ],
  ])('%s frees the id so a later start runs', (_name, finish) => {
    const {uploads, started, updates} = makeUploads()
    uploads.start({postId: 'post', item: image()})
    finish(started[0].attempt)
    expect(updates).toHaveLength(1)
    uploads.start({postId: 'post', item: image()})
    expect(started).toHaveLength(2)
  })

  test('a failure cancels the failed worker', () => {
    const {uploads, started} = makeUploads()
    uploads.start({postId: 'post', item: image()})
    started[0].attempt.reportFailure(retryableFailure)
    expect(started[0].cancel).toHaveBeenCalledTimes(1)
  })

  test('has already freed the id when the update is delivered', () => {
    let startedDuringUpdate = 0
    const {uploads, started} = makeUploads({
      onUpdate: () => {
        uploads.start({postId: 'post', item: image()})
        startedDuringUpdate = started.length
      },
    })
    uploads.start({postId: 'post', item: image()})
    started[0].attempt.reportStatus({status: {state: 'uploaded', blob}})
    expect(startedDuringUpdate).toBe(2)
  })
})

describe('retained compression', () => {
  function retain({release}: {release: () => void}) {
    const h = makeUploads()
    h.uploads.start({postId: 'post', item: videoItem()})
    const lease = h.started[0].attempt.retainCompressedVideo({video, release})!
    return {...h, lease}
  }

  test('survives cancel so a later attempt can lease it', () => {
    const release = jest.fn()
    const {uploads, started, lease} = retain({release})
    lease.release()
    uploads.cancel({mediaId: 'vid'})
    uploads.start({postId: 'post', item: videoItem()})
    const second = started[1].attempt.acquireCompressedVideo()
    expect(second?.video).toBe(video)
    expect(release).not.toHaveBeenCalled()
  })

  test('uploaded retires it, and cleanup waits for the last lease', () => {
    const release = jest.fn()
    const {started, lease} = retain({release})
    started[0].attempt.reportStatus({status: {state: 'uploaded', blob}})
    expect(release).not.toHaveBeenCalled()
    lease.release()
    expect(release).toHaveBeenCalledTimes(1)
  })

  test('an uploaded video retires it, and cleanup waits for the last lease', () => {
    const release = jest.fn()
    const {started, lease} = retain({release})
    started[0].attempt.reportStatus({status: {state: 'uploaded', blob}})
    expect(started[0].attempt.acquireCompressedVideo()).toBeUndefined()
    expect(release).not.toHaveBeenCalled()
    lease.release()
    expect(release).toHaveBeenCalledTimes(1)
  })

  test('a retryable failure keeps it and a final failure retires it', () => {
    const kept = jest.fn()
    const a = retain({release: kept})
    a.lease.release()
    a.started[0].attempt.reportFailure(retryableFailure)
    expect(kept).not.toHaveBeenCalled()

    const dropped = jest.fn()
    const b = retain({release: dropped})
    b.lease.release()
    b.started[0].attempt.reportFailure(finalFailure)
    expect(dropped).toHaveBeenCalledTimes(1)
  })

  test('forget and destroy release it', () => {
    const forgotten = jest.fn()
    const a = retain({release: forgotten})
    a.lease.release()
    a.uploads.forget({mediaId: 'vid'})
    expect(forgotten).toHaveBeenCalledTimes(1)

    const destroyed = jest.fn()
    const b = retain({release: destroyed})
    b.lease.release()
    b.uploads.destroy()
    expect(destroyed).toHaveBeenCalledTimes(1)
  })

  test('a stale attempt cannot retain or lease', () => {
    const release = jest.fn()
    const {uploads, started} = makeUploads()
    uploads.start({postId: 'post', item: videoItem()})
    uploads.cancel({mediaId: 'vid'})
    expect(
      started[0].attempt.retainCompressedVideo({video, release}),
    ).toBeUndefined()
    expect(started[0].attempt.acquireCompressedVideo()).toBeUndefined()
  })
})

describe('video telemetry identity', () => {
  test('links a restart to the previous attempt until forgotten', () => {
    const {uploads, started} = makeUploads()
    uploads.start({postId: 'post', item: videoItem()})
    started[0].attempt.setVideoTelemetry({telemetry: telemetry('u1')})
    uploads.cancel({mediaId: 'vid'})
    uploads.start({postId: 'post', item: videoItem(), restartReason: 'retry'})
    expect(started[1].restart).toEqual({
      reason: 'retry',
      previousUploadId: 'u1',
    })

    uploads.forget({mediaId: 'vid'})
    uploads.start({postId: 'post', item: videoItem(), restartReason: 'retry'})
    expect(started[2].restart).toEqual({
      reason: 'retry',
      previousUploadId: undefined,
    })
  })
})

describe('caption uploads', () => {
  const en = {lang: 'en', content: 'hello'}
  const uploaded = {blob}

  test('runs one upload per exact contents, independent of the video', () => {
    const {uploads, started, captions} = makeUploads()
    uploads.start({postId: 'post', item: videoItem()})
    uploads.startCaption({postId: 'post', mediaId: 'vid', caption: en})
    uploads.startCaption({postId: 'post', mediaId: 'vid', caption: en})
    uploads.startCaption({
      postId: 'post',
      mediaId: 'vid',
      caption: {lang: 'en', content: 'other'},
    })
    expect(captions.map(c => c.caption.content)).toEqual(['hello', 'other'])
    expect(started[0].cancel).not.toHaveBeenCalled()
  })

  test('cancelCaptions stops only contents not kept, and drops their results', () => {
    const {uploads, captions, updates} = makeUploads()
    uploads.startCaption({postId: 'post', mediaId: 'vid', caption: en})
    const other = {lang: 'de', content: 'hallo'}
    uploads.startCaption({postId: 'post', mediaId: 'vid', caption: other})

    uploads.cancelCaptions({mediaId: 'vid', keep: [en]})
    expect(captions[0].cancel).not.toHaveBeenCalled()
    expect(captions[1].cancel).toHaveBeenCalled()

    captions[1].attempt.reportUploaded(uploaded)
    captions[0].attempt.reportUploaded(uploaded)
    expect(updates).toEqual([
      {
        type: 'caption-upload',
        postId: 'post',
        mediaId: 'vid',
        upload: {...en, state: 'uploaded', blob},
      },
    ])
  })

  test.each([
    [
      'forget',
      (u: ReturnType<typeof makeUploads>['uploads']) =>
        u.forget({mediaId: 'vid'}),
    ],
    ['destroy', (u: ReturnType<typeof makeUploads>['uploads']) => u.destroy()],
  ])('%s cancels captions and drops their results', (_name, retire) => {
    const {uploads, captions, updates} = makeUploads()
    uploads.startCaption({postId: 'post', mediaId: 'vid', caption: en})
    retire(uploads)
    captions[0].attempt.reportUploaded(uploaded)
    expect(captions[0].cancel).toHaveBeenCalled()
    expect(updates).toEqual([])
  })

  test('a failure reports through the video telemetry', () => {
    const t = {...telemetry('u1'), captionsFailed: jest.fn()}
    const {uploads, started, captions, updates} = makeUploads()
    uploads.start({postId: 'post', item: videoItem()})
    started[0].attempt.setVideoTelemetry({telemetry: t})
    uploads.startCaption({postId: 'post', mediaId: 'vid', caption: en})
    const cause = new Error('x')
    captions[0].attempt.reportFailure({
      status: {code: 'caption-failed', retryable: true},
      diagnostic: {kind: 'unexpected', cause},
    })
    expect(t.captionsFailed).toHaveBeenCalledWith(cause)
    expect(updates.at(-1)).toEqual({
      type: 'caption-upload',
      postId: 'post',
      mediaId: 'vid',
      upload: {...en, state: 'failed', code: 'caption-failed', retryable: true},
      diagnostic: {kind: 'unexpected', cause},
    })
  })
})

describe('destroy', () => {
  test('cancels running attempts once with the reason, and is idempotent', () => {
    const {uploads, started} = makeUploads()
    uploads.start({postId: 'post', item: image({id: 'a'})})
    uploads.start({postId: 'post', item: videoItem({id: 'b'})})
    uploads.destroy({abandoned: 'closed'})
    uploads.destroy({abandoned: 'closed'})
    for (const entry of started) {
      expect(entry.cancel).toHaveBeenCalledTimes(1)
      expect(entry.cancel).toHaveBeenCalledWith({abandoned: 'closed'})
    }
  })

  test('start does nothing afterwards', () => {
    const {uploads, started} = makeUploads()
    uploads.destroy()
    uploads.start({postId: 'post', item: image()})
    expect(started).toHaveLength(0)
  })
})

describe('publication', () => {
  test('reportPublished works after destroy and reports once', () => {
    const t = telemetry('u1')
    const {uploads, started} = makeUploads()
    uploads.start({postId: 'post', item: videoItem()})
    started[0].attempt.setVideoTelemetry({telemetry: t, blob})
    uploads.destroy({abandoned: 'closed'})

    uploads.reportPublished({plan: planVideoEmbedding()})
    uploads.reportPublished({plan: planVideoEmbedding()})
    expect(t.published).toHaveBeenCalledTimes(1)
  })

  test('reportPublishUncertain names the videos and leaves them publishable', () => {
    const t = telemetry('u1')
    const {uploads, started, metric} = makeUploads()
    uploads.start({postId: 'post', item: videoItem()})
    started[0].attempt.setVideoTelemetry({telemetry: t, blob})

    uploads.reportPublishUncertain({
      plan: planVideoEmbedding(),
      cause: new Error('x'),
    })
    expect(metric).toHaveBeenCalledWith(
      'composer:publish:uncertain',
      expect.objectContaining({postCount: 1, videoUploadIds: ['u1']}),
    )
    uploads.reportPublished({plan: planVideoEmbedding()})
    expect(t.published).toHaveBeenCalledTimes(1)
  })
})

const videoBlob = {
  $type: 'blob',
  ref: {$link: 'video'},
  mimeType: 'video/mp4',
  size: 1,
} as unknown as BlobRef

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

/** A promise a test settles, for holding a worker at one phase. */
/**
 * A store running the real video worker and real telemetry. Defaults
 * complete in one step: no compression probe, and an upload that returns an
 * already finished job.
 */
function makeStore(
  video: Partial<VideoUploadDependencies> = {},
  caption: Partial<CaptionUploadDependencies> = {},
) {
  const {metric, analytics} = fakeAnalytics()
  const store = createTestStore({
    analytics,
    __uploadWorkers: realUploadWorkers({
      video: {
        createVideoTelemetry,
        getVideoMetadata: () => Promise.resolve(source),
        compressVideo: () => Promise.resolve(compressed),
        uploadVideo: () =>
          Promise.resolve({
            state: 'JOB_STATE_COMPLETED',
            jobId: 'job-1',
            blob: videoBlob,
          } as never),
        createVideoServiceClient: completedJobClient({blob: videoBlob}),
        ...video,
      },
      caption,
    }),
  })
  const postId = rootPostId(store)
  return {
    store,
    postId,
    /** Event names in emission order. */
    events: () => metric.mock.calls.map(([event]) => event),
    payload: (event: string) =>
      metric.mock.calls.find(([name]) => name === event)?.[1],
    addVideo(captions?: Array<{lang: string; content: string}>) {
      const input = {kind: 'video' as const, uri: source.uri, captions}
      return store.actions.addMedia(postId, [input])!.addedMediaIds[0]
    },
    video(mediaId: string) {
      return getMediaItems({
        media: store.getState().posts[postId].attachments.media,
      }).find(item => item.id === mediaId) as PostMediaVideo
    },
  }
}

/** A plan whose only post record carries `embed`, as a write would. */
function planEmbedding({
  postId,
  embed,
}: {
  postId: string
  embed: unknown
}): ThreadPlan {
  return {
    posts: [{postId, record: {embed}}],
  } as unknown as ThreadPlan
}

const fullFunnel = [
  'video:upload:picked',
  'video:upload:compressStarted',
  'video:upload:compressCompleted',
  'video:upload:uploadStarted',
  'video:upload:uploadCompleted',
  'video:upload:processingStarted',
  'video:upload:processingCompleted',
]

describe('video telemetry', () => {
  test('records the existing composer funnel, ending in publication', async () => {
    const harness = makeStore({
      compressVideo: (_asset, opts) => {
        opts?.onProbe?.({
          durationMs: 3000,
          width: 1920,
          height: 1080,
          bitrate: 1000,
          frameRate: 30,
        } as never)
        return Promise.resolve(compressed)
      },
    })
    const mediaId = harness.addVideo()
    await flush()

    expect(harness.video(mediaId).upload.state).toBe('uploaded')
    expect(harness.events()).toEqual([
      'video:upload:picked',
      'video:upload:compressStarted',
      'video:upload:probed',
      ...fullFunnel.slice(2),
    ])
    /* Source metadata comes from worker preparation, not the input. */
    expect(harness.payload('video:upload:picked')).toMatchObject({
      sourceMimeType: 'video/mp4',
      sourceBytes: 2048,
      sourceWidth: 1920,
      sourceHeight: 1080,
    })

    harness.store.reportPublished({
      plan: planEmbedding({
        postId: harness.postId,
        embed: {$type: 'app.bsky.embed.video', video: videoBlob},
      }),
    })
    expect(harness.events().at(-1)).toBe('video:upload:published')
    const picked = harness.payload('video:upload:picked') as {uploadId: string}
    expect(harness.payload('video:upload:published')).toMatchObject({
      uploadId: picked.uploadId,
    })
  })

  test('records a compression passthrough as skipped', async () => {
    const harness = makeStore({
      compressVideo: () =>
        Promise.resolve({...compressed, passthroughReason: 'gif'}),
    })
    harness.addVideo()
    await flush()

    expect(harness.events()).toContain('video:upload:compressSkipped')
    expect(harness.events()).not.toContain('video:upload:compressCompleted')
    expect(harness.payload('video:upload:compressSkipped')).toMatchObject({
      skipReason: 'gif',
    })
  })

  test('records processing that finishes after polling', async () => {
    const harness = makeStore({
      uploadVideo: () =>
        Promise.resolve({
          state: 'JOB_STATE_ENCODING',
          jobId: 'job-1',
        } as never),
      createVideoServiceClient: (() => ({
        call: () =>
          Promise.resolve({
            jobStatus: {
              state: 'JOB_STATE_COMPLETED',
              jobId: 'job-1',
              blob: videoBlob,
            },
          }),
      })) as never,
      sleep: () => Promise.resolve(),
    })
    harness.addVideo()
    await flush()

    expect(harness.events()).toEqual(fullFunnel)
    expect(harness.payload('video:upload:processingStarted')).toMatchObject({
      jobId: 'job-1',
    })
  })

  const failures = [
    {
      stage: 'compression',
      event: 'video:upload:compressFailed',
      video: {
        compressVideo: () => Promise.reject(new Error('compress failed')),
      },
    },
    {
      stage: 'upload',
      event: 'video:upload:uploadFailed',
      video: {uploadVideo: () => Promise.reject(new Error('upload failed'))},
    },
    {
      stage: 'an oversized output',
      event: 'video:upload:uploadFailed',
      video: {
        compressVideo: () =>
          Promise.resolve({...compressed, size: Number.MAX_SAFE_INTEGER}),
      },
    },
    {
      stage: 'processing',
      event: 'video:upload:processingFailed',
      video: {
        uploadVideo: () =>
          Promise.resolve({
            state: 'JOB_STATE_FAILED',
            jobId: 'job-1',
            error: 'bad video',
          }),
      },
    },
  ] as const
  test.each(failures)('$stage fails once as $event', async ({event, video}) => {
    const harness = makeStore(video as Partial<VideoUploadDependencies>)
    const mediaId = harness.addVideo()
    await flush()

    expect(harness.video(mediaId).upload.state).toBe('failed')
    const failed = harness.events().filter(name => name.endsWith('Failed'))
    expect(failed).toEqual([event])
  })

  test('a source that fails validation reports its code and is never compressed', async () => {
    const harness = makeStore({
      getVideoMetadata: () =>
        Promise.resolve({...source, duration: Number.MAX_SAFE_INTEGER}),
    })
    const mediaId = harness.addVideo()
    await flush()

    expect(harness.video(mediaId).upload.state).toBe('failed')
    expect(harness.events()).toEqual([
      'video:upload:picked',
      'video:upload:validationFailed',
    ])
    expect(harness.payload('video:upload:validationFailed')).toMatchObject({
      code: 'video-too-long',
    })
  })

  test('an unreadable source reports prepareFailed before any upload id', async () => {
    const harness = makeStore({
      getVideoMetadata: () => Promise.reject(new TypeError('unreadable')),
    })
    const mediaId = harness.addVideo()
    await flush()

    expect(harness.video(mediaId).upload.state).toBe('failed')
    expect(harness.events()).toEqual(['video:upload:prepareFailed'])
    expect(harness.payload('video:upload:prepareFailed')).toEqual({
      step: 'metadata',
      restored: false,
      sourceMimeType: undefined,
      errorClass: 'TypeError',
    })
  })

  test('a restored Android video that cannot be copied reports the copy step', async () => {
    mockIsAndroid = true
    const harness = makeStore({
      copyVideoToCache: () => Promise.reject(new Error('copy failed')),
    })
    harness.store.actions.addMedia(harness.postId, [
      {
        kind: 'video',
        uri: source.uri,
        mimeType: 'video/mp4',
        localRefPath: 'draft-video.mp4',
      },
    ])
    await flush()

    expect(harness.events()).toEqual(['video:upload:prepareFailed'])
    expect(harness.payload('video:upload:prepareFailed')).toEqual({
      step: 'copy',
      restored: true,
      sourceMimeType: 'video/mp4',
      errorClass: 'Error',
    })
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
  ])('$action abandons an in-flight upload', async ({remove}) => {
    const upload = deferred<never>()
    const harness = makeStore({uploadVideo: () => upload.promise})
    const mediaId = harness.addVideo()
    await flush()

    remove(harness, mediaId)
    await flush()

    expect(harness.events().at(-1)).toBe('video:upload:abandoned')
    expect(harness.payload('video:upload:abandoned')).toMatchObject({
      phase: 'upload',
      reason: 'removed',
    })
  })

  test('closing the composer abandons an in-flight upload as closed', async () => {
    const upload = deferred<never>()
    const harness = makeStore({uploadVideo: () => upload.promise})
    harness.addVideo()
    await flush()

    harness.store.destroy()
    await flush()

    expect(harness.events().at(-1)).toBe('video:upload:abandoned')
    expect(harness.payload('video:upload:abandoned')).toMatchObject({
      phase: 'upload',
      reason: 'closed',
    })
  })

  test('a caption edit neither restarts nor abandons the video attempt', async () => {
    const upload = deferred<never>()
    const harness = makeStore(
      {uploadVideo: () => upload.promise},
      {uploadBlob: () => Promise.resolve({blob: videoBlob})},
    )
    const mediaId = harness.addVideo()
    await flush()

    harness.store.actions.setVideoCaptions(harness.postId, mediaId, [
      {lang: 'en', content: 'WEBVTT'},
    ])
    await flush()

    expect(harness.events()).not.toContain('video:upload:abandoned')
    expect(harness.events()).not.toContain('video:upload:restarted')
    expect(harness.events().filter(name => name.endsWith(':picked'))).toEqual([
      'video:upload:picked',
    ])
  })

  test('a retry is a linked new attempt', async () => {
    const uploadVideo = jest.fn<VideoUploadDependencies['uploadVideo']>()
    uploadVideo.mockRejectedValueOnce(new Error('upload failed'))
    uploadVideo.mockResolvedValue({
      state: 'JOB_STATE_COMPLETED',
      jobId: 'job-1',
      blob: videoBlob,
    } as never)
    const harness = makeStore({uploadVideo})
    const mediaId = harness.addVideo()
    await flush()
    const first = harness.payload('video:upload:picked') as {uploadId: string}

    harness.store.actions.retryMediaUpload(harness.postId, mediaId)
    await flush()

    expect(harness.video(mediaId).upload.state).toBe('uploaded')
    expect(harness.payload('video:upload:restarted')).toMatchObject({
      reason: 'retry',
      previousUploadId: first.uploadId,
    })
  })

  test('a fresh selection is not a restart', async () => {
    const harness = makeStore()
    harness.addVideo()
    await flush()

    expect(harness.events()).not.toContain('video:upload:restarted')
  })

  test('a caption failure and retry report through the uploaded video telemetry', async () => {
    let failCaption!: (error: unknown) => void
    const uploadBlob = jest.fn<CaptionUploadDependencies['uploadBlob']>()
    uploadBlob.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        failCaption = reject
      }),
    )
    uploadBlob.mockResolvedValue({blob: videoBlob})
    const harness = makeStore({}, {uploadBlob})
    const mediaId = harness.addVideo([{lang: 'en', content: 'WEBVTT'}])
    await flush()
    failCaption(new Error('caption failed'))
    await flush()
    expect(harness.video(mediaId).upload.state).toBe('uploaded')
    expect(harness.events()).toEqual([
      ...fullFunnel,
      'video:upload:captionsFailed',
    ])
    const picked = harness.payload('video:upload:picked') as {uploadId: string}
    expect(harness.payload('video:upload:captionsFailed')).toMatchObject({
      uploadId: picked.uploadId,
      jobId: 'job-1',
      errorClass: 'Error',
    })

    harness.store.actions.retryMediaUpload(harness.postId, mediaId)
    await flush()
    expect(uploadBlob).toHaveBeenCalledTimes(2)
    /* No new funnel: the retry only uploaded the caption. */
    expect(harness.events()).toEqual([
      ...fullFunnel,
      'video:upload:captionsFailed',
    ])

    harness.store.reportPublished({
      plan: planEmbedding({
        postId: harness.postId,
        embed: {$type: 'app.bsky.embed.video', video: videoBlob},
      }),
    })
    expect(harness.events().at(-1)).toBe('video:upload:published')
  })

  test('publication matches the embedded blob, reporting each video once', async () => {
    const harness = makeStore()
    harness.addVideo()
    await flush()
    const other = {...videoBlob}

    harness.store.reportPublished({
      plan: planEmbedding({
        postId: harness.postId,
        embed: {$type: 'app.bsky.embed.video', video: other},
      }),
    })
    expect(harness.events()).not.toContain('video:upload:published')

    const withQuote = planEmbedding({
      postId: harness.postId,
      embed: {
        $type: 'app.bsky.embed.recordWithMedia',
        record: {},
        media: {$type: 'app.bsky.embed.video', video: videoBlob},
      },
    })
    harness.store.reportPublished({plan: withQuote})
    harness.store.reportPublished({plan: withQuote})
    const published = harness
      .events()
      .filter(name => name === 'video:upload:published')
    expect(published).toHaveLength(1)
  })

  test('an uncertain write reports its videos and keeps them publishable', async () => {
    const harness = makeStore()
    harness.addVideo()
    await flush()
    const picked = harness.payload('video:upload:picked') as {uploadId: string}
    const plan = planEmbedding({
      postId: harness.postId,
      embed: {$type: 'app.bsky.embed.video', video: videoBlob},
    })

    harness.store.reportPublishUncertain({plan, cause: new TypeError('lost')})
    expect(harness.payload('composer:publish:uncertain')).toEqual({
      postCount: 1,
      videoUploadIds: [picked.uploadId],
      errorClass: 'TypeError',
    })

    /* Reconciliation may still confirm the write. */
    harness.store.reportPublished({plan})
    expect(harness.events().at(-1)).toBe('video:upload:published')
  })

  test('publication is reported after the store is destroyed', async () => {
    const harness = makeStore()
    harness.addVideo()
    await flush()
    harness.store.destroy()

    harness.store.reportPublished({
      plan: planEmbedding({
        postId: harness.postId,
        embed: {$type: 'app.bsky.embed.video', video: videoBlob},
      }),
    })
    expect(harness.events().at(-1)).toBe('video:upload:published')
  })
})
