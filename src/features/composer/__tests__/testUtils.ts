import {type BlobRef, type Client} from '@atproto/lex'
import {jest} from '@jest/globals'

import {type LinkResolvers} from '#/lib/api/resolve'
import {AbortError} from '#/lib/async/cancelable'
import {type VideoTelemetry} from '#/lib/media/video/telemetry'
import {type AnalyticsContextType} from '#/analytics'
import {createThreadStore} from '#/features/composer/store'
import {
  type UploadDiagnostic,
  type UploadRuntime,
  type UploadStatus,
} from '#/features/composer/store/types'
import {
  type CaptionUploadDependencies,
  type ImageUploadAttempt,
  type ImageUploadDependencies,
  startCaptionUpload,
  startImageUpload,
  startVideoUpload,
  type UploadAttempt,
  type UploadWorkerOverrides,
  type VideoUploadAttempt,
  type VideoUploadDependencies,
} from '#/features/composer/store/uploads/workers'

/** Analytics whose metrics a test can inspect; nothing is sent. */
export function fakeAnalytics() {
  const metric = jest.fn<AnalyticsContextType['metric']>()
  return {metric, analytics: {metric} as unknown as AnalyticsContextType}
}

/**
 * Placeholder account inputs for stores under test. Tests that exercise real
 * workers use `realUploadWorkers` (or call a worker directly with fakes) so
 * nothing reaches the network.
 */
export const testUploadRuntime: UploadRuntime & {
  analytics: AnalyticsContextType
} = {
  pdsClient: {} as Client,
  pdsUrl: 'https://pds.example.test',
  analytics: fakeAnalytics().analytics,
}

/**
 * A store with test defaults: no default languages, `testUploadRuntime`, no
 * link resolvers, and sequential ids (`id-1`, `id-2`, ...). Any option passed
 * replaces its default.
 */
export function createTestStore(
  options: Partial<Parameters<typeof createThreadStore>[0]> = {},
) {
  let id = 0
  return createThreadStore({
    defaultLanguages: [],
    ...testUploadRuntime,
    resolvers: {} as LinkResolvers,
    __createId: () => `id-${++id}`,
    ...options,
  })
}

/** The id of the first post in the thread. */
export function rootPostId(store: ReturnType<typeof createThreadStore>) {
  return Object.keys(store.getState().posts)[0]
}

/** A promise with its settle functions, for controlling async ordering. */
export function deferred<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (cause: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return {promise, resolve, reject}
}

/** Telemetry that records nothing, for worker tests that do not assert it. */
export function noopVideoTelemetry(): VideoTelemetry {
  const noop = () => {}
  return {
    uploadId: 'test-upload',
    engine: 'test',
    picked: noop,
    restarted: noop,
    validationFailed: noop,
    compressStarted: noop,
    probed: noop,
    compressSkipped: noop,
    compressCompleted: noop,
    compressFailed: noop,
    uploadStarted: noop,
    uploadCompleted: noop,
    uploadFailed: noop,
    processingStarted: noop,
    processingCompleted: noop,
    processingFailed: noop,
    captionsFailed: noop,
    cancelled: noop,
    published: noop,
  }
}

/**
 * An attempt whose every member is a `jest.fn`, for worker tests that assert
 * the calls. Pass overrides for members that must return something.
 */
export function fakeUploadAttempt(
  overrides: Partial<VideoUploadAttempt> = {},
): ImageUploadAttempt & VideoUploadAttempt {
  return {
    reportStatus: jest.fn(),
    reportFailure: jest.fn(),
    setSourceMetadata: jest.fn(),
    setCompressionResult: jest.fn(),
    acquireCompressedVideo: jest.fn(() => undefined),
    retainCompressedVideo: jest.fn(() => undefined),
    setVideoTelemetry: jest.fn(),
    ...overrides,
  }
}

/**
 * Sends any status through the matching attempt callback. A failure gets the
 * diagnostic the store would otherwise need from the worker, defaulting to
 * `operational` for a retryable failure and `validation` otherwise.
 */
export function reportAnyStatus({
  attempt,
  status,
  diagnostic,
}: {
  attempt: UploadAttempt
  status: UploadStatus
  diagnostic?: UploadDiagnostic
}) {
  if (status.state === 'failed') {
    attempt.reportFailure({
      status,
      diagnostic: diagnostic ?? {
        kind: status.retryable ? 'operational' : 'validation',
        cause: undefined,
      },
    })
  } else {
    attempt.reportStatus({status})
  }
}

/** Keeps callbacks callable after cancellation to exercise store-side ownership. */
export function manualUploadWorkers() {
  type Options =
    | Parameters<NonNullable<UploadWorkerOverrides['startImageUpload']>>[0]
    | Parameters<NonNullable<UploadWorkerOverrides['startVideoUpload']>>[0]
  const attempts: Array<
    Options & {
      /**
       * Typed as both kinds so a test can call whichever members its item
       * has; the store gives an image attempt no video members.
       */
      attempt: ImageUploadAttempt & VideoUploadAttempt
      postId: string
      mediaId: string
      cancel: jest.Mock
      report: (status: UploadStatus, diagnostic?: UploadDiagnostic) => void
    }
  > = []
  const start = (options: Options) => {
    const entry = {
      ...options,
      cancel: jest.fn(),
      postId: options.media.postId,
      mediaId: options.media.id,
      report: (status: UploadStatus, diagnostic?: UploadDiagnostic) =>
        reportAnyStatus({attempt: options.attempt, status, diagnostic}),
    }
    attempts.push(entry as (typeof attempts)[number])
    return {cancel: entry.cancel}
  }
  const captions = manualCaptionUploads()
  const workers: UploadWorkerOverrides = {
    startImageUpload: start,
    startVideoUpload: start,
    startCaptionUpload: captions.start,
  }
  /** Attempts the store has not cancelled. */
  const uncancelled = () =>
    attempts.filter(attempt => attempt.cancel.mock.calls.length === 0)
  return {attempts, workers, uncancelled, captionUploads: captions.uploads}
}

/**
 * Caption uploads a test settles by hand. Callbacks stay callable after
 * cancellation to exercise store-side ownership.
 */
export function manualCaptionUploads() {
  type Options = Parameters<
    NonNullable<UploadWorkerOverrides['startCaptionUpload']>
  >[0]
  const uploads: Array<
    Options & {
      cancel: jest.Mock
      succeed: (blob: BlobRef) => void
      fail: (args?: {retryable?: boolean; cause?: unknown}) => void
    }
  > = []
  const start = (options: Options) => {
    const entry = {
      ...options,
      cancel: jest.fn(),
      succeed: (blob: BlobRef) => options.attempt.reportUploaded({blob}),
      fail: ({
        retryable = true,
        cause,
      }: {retryable?: boolean; cause?: unknown} = {}) =>
        options.attempt.reportFailure({
          status: {code: 'caption-failed', retryable},
          diagnostic: {kind: 'unexpected', cause},
        }),
    }
    uploads.push(entry)
    return {cancel: entry.cancel}
  }
  return {uploads, start}
}

/** A dependency the test does not expect the worker to reach. */
function unexpected(name: string) {
  return jest.fn(() => {
    throw new Error(`Unexpected ${name} call`)
  }) as never
}

/**
 * Unbounded stand-in for the compression limiter that keeps the real
 * already-aborted contract. Tests of the cap pass a real
 * `createConcurrencyLimit` instead; never the production singleton.
 */
const unboundedCompression: ImageUploadDependencies['limitImageCompression'] =
  ({task, signal}) =>
    signal.aborted ? Promise.reject(new AbortError()) : task()

/** Complete image-worker fakes; pass the dependencies a test exercises. */
export function fakeImageDependencies(
  overrides: Partial<ImageUploadDependencies> = {},
): ImageUploadDependencies {
  return {
    getImageDimensions: unexpected('getImageDimensions'),
    compressImage: unexpected('compressImage'),
    uploadBlob: unexpected('uploadBlob'),
    releaseCompressedImage:
      jest.fn<ImageUploadDependencies['releaseCompressedImage']>(),
    limitImageCompression: unboundedCompression,
    ...overrides,
  }
}

/**
 * A `createVideoServiceClient` whose `getJobStatus` reports a finished job with
 * `blob`. The worker takes a video's blob only from polling, so tests that
 * expect an `uploaded` video need one of these (or a real job poll).
 */
export function completedJobClient({
  blob,
  jobId = 'job-1',
}: {
  blob: BlobRef
  jobId?: string
}) {
  const call = jest.fn(
    (_method: unknown, _params: unknown, _options?: unknown) =>
      Promise.resolve({jobStatus: {state: 'JOB_STATE_COMPLETED', jobId, blob}}),
  )
  const createClient = () => ({call})
  return Object.assign(createClient, {
    call,
  }) as unknown as VideoUploadDependencies['createVideoServiceClient'] & {
    call: typeof call
  }
}

/** Complete video-worker fakes; pass the dependencies a test exercises. */
export function fakeVideoDependencies(
  overrides: Partial<VideoUploadDependencies> = {},
): VideoUploadDependencies {
  return {
    getVideoMetadata: unexpected('getVideoMetadata'),
    getImageDimensions: unexpected('getImageDimensions'),
    getFileSize: unexpected('getFileSize'),
    copyVideoToCache: unexpected('copyVideoToCache'),
    createVideoTelemetry: noopVideoTelemetry,
    compressVideo: unexpected('compressVideo'),
    limitVideoCompression: unboundedCompression,
    uploadVideo: unexpected('uploadVideo'),
    releaseCompressedVideo:
      jest.fn<VideoUploadDependencies['releaseCompressedVideo']>(),
    createVideoServiceClient: unexpected('createVideoServiceClient'),
    sleep: unexpected('sleep'),
    ...overrides,
  }
}

/**
 * The real workers for `__uploadWorkers`, with the store's production
 * dependencies replaced by complete fakes.
 */
export function realUploadWorkers({
  image,
  video,
  caption,
}: {
  image?: Partial<ImageUploadDependencies>
  video?: Partial<VideoUploadDependencies>
  caption?: Partial<CaptionUploadDependencies>
}): UploadWorkerOverrides {
  return {
    startImageUpload: opts =>
      startImageUpload({...opts, ...fakeImageDependencies(image)}),
    startVideoUpload: opts =>
      startVideoUpload({...opts, ...fakeVideoDependencies(video)}),
    startCaptionUpload: opts =>
      startCaptionUpload({
        ...opts,
        uploadBlob: unexpected('uploadBlob'),
        ...caption,
      }),
  }
}

/** Waits one macrotask so all pending promise work settles. */
export function flush() {
  return new Promise<void>(resolve => setTimeout(resolve, 0))
}
