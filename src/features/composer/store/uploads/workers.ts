/*
 * Upload workers: prepare, compress, and upload one image, video, or caption
 * with the app's existing media code. The upload service starts and guards
 * them; a worker never chooses its own dependencies.
 *
 * Resource ownership: each resource has one owner and a last reader, and
 * cleanup errors never change an upload's outcome.
 * - Sources, `original`, `supersededUri`, and draft files belong to the
 *   caller or draft storage and are never released here.
 * - A web metadata probe URL is released by the production metadata adapter
 *   once its scalars are read (see `createScalarVideoMetadata`).
 * - The selected image compression output is released by the image worker
 *   once its upload, or a cancelled or failed attempt, settles.
 * - A native encoded video output and an Android readable copy belong to the
 *   attempt until the retained compression entry takes them over, which
 *   releases them after its last reader.
 * - Pass-through, GIF, and web video output alias the source, the readable
 *   copy, or memory, and are never deleted.
 */
import {type ImagePickerAsset} from 'expo-image-picker'
import {type BlobRef} from '@atproto/lex'

import {AbortError} from '#/lib/async/cancelable'
import {
  IMAGE_SIZE_CONFIG_POSTS,
  SUPPORTED_MIME_TYPES,
  VIDEO_MAX_DURATION_MS,
  VIDEO_MAX_SIZE,
} from '#/lib/constants'
import {VideoTooLargeError} from '#/lib/media/video/errors'
import {errorClass, type VideoTelemetry} from '#/lib/media/video/telemetry'
import {
  type CompressedVideo,
  type VideoAbandonReason,
  type VideoValidationFailure,
} from '#/lib/media/video/types'
import {type ComposerImage} from '#/state/gallery'
import {type AnalyticsContextType} from '#/analytics'
import {IS_ANDROID, IS_WEB} from '#/env'
import {isComposerCancellation} from '#/features/composer/errorReporting'
import {validDimensions} from '#/features/composer/store/media'
import {
  type PostMediaImage,
  type PostMediaVideo,
  type PreparedImage,
  type PreparedVideo,
  type ResolvedSourceMetadata,
  type UploadDiagnostic,
  type UploadErrorCode,
  type UploadRuntime,
  type UploadStatus,
  type VideoCaption,
} from '#/features/composer/store/types'
import {type createConcurrencyLimit} from '#/features/composer/store/uploads/createConcurrencyLimit'
import {
  classifyUploadError,
  MediaValidationError,
  VideoJobError,
} from '#/features/composer/store/uploads/errors'
import {
  type GetVideoMetadata,
  prepareImageSource,
  prepareVideoSource,
} from '#/features/composer/store/uploads/prepareMediaSource'
import {app} from '#/lexicons'

/** Runtime handle owned by the upload service; never in ThreadState. */
export type UploadTask = {
  /**
   * `abandoned` marks a user giving up on the media, which video telemetry
   * reports: `'removed'` for removing it or its post, `'closed'` for closing
   * the composer. Other cancellations, such as a teardown, are silent: they
   * end the attempt's telemetry trace without an abandoned event.
   */
  cancel(options?: {abandoned?: VideoAbandonReason}): void
}

/** Test-only worker seam; production uses the real workers below. */
export type UploadWorkerOverrides = {
  startImageUpload?: (opts: ImageOptions) => UploadTask
  startVideoUpload?: (opts: VideoOptions) => UploadTask
  startCaptionUpload?: (opts: CaptionOptions) => UploadTask
}

/**
 * One upload attempt for one item. The upload service (`service.ts`) binds
 * and guards these; calls from a stale attempt are ignored.
 */
export type UploadAttempt = {
  /** Reports progress or completion; failures go through `reportFailure`. */
  reportStatus(args: {status: Exclude<UploadStatus, {state: 'failed'}>}): void
  /** Diagnostics travel beside worker status, never inside published snapshots. */
  reportFailure(args: {
    status: Extract<UploadStatus, {state: 'failed'}>
    diagnostic: UploadDiagnostic
  }): void
  /**
   * Called with the prepared source metadata. The store keeps what the item
   * did not know, so a retry of the same item does not read the source again.
   */
  setSourceMetadata(args: {metadata: ResolvedSourceMetadata}): void
}

export type ImageUploadAttempt = UploadAttempt & {
  /**
   * Called after local compression, before the upload starts. Records the
   * compressed output alongside the original source; it does not mark the
   * upload complete.
   */
  setCompressionResult(args: {prepared: PreparedImage}): void
}

export type VideoUploadAttempt = UploadAttempt & {
  /**
   * Called after local compression, before the upload starts. Records the
   * compressed output alongside the original source; it does not mark the
   * upload complete. A video's dimensions are the source's, not the output's
   * (see `PreparedVideo`).
   */
  setCompressionResult(args: {prepared: PreparedVideo}): void
  /**
   * Leases the compression result an earlier attempt retained, if any. The
   * attempt must release the lease.
   */
  acquireCompressedVideo(): CompressedVideoLease | undefined
  /**
   * Retains a completed, validated compression result for later attempts
   * and returns this attempt's lease on it. When `release` is given (the
   * output aliases a readable copy, or is a native encoded file), on success
   * the upload service takes over calling it, once nothing reads the output.
   * Returns undefined, taking nothing over, when the attempt is stale.
   */
  retainCompressedVideo(args: {
    video: CompressedVideo
    release?: () => void
  }): CompressedVideoLease | undefined
  /**
   * Called when the attempt creates its telemetry, and again with the blob
   * once the video is processed. The upload service links retries, caption
   * failures, and publication to the latest instance.
   */
  setVideoTelemetry(args: {telemetry: VideoTelemetry; blob?: BlobRef}): void
}

/**
 * One upload of one caption's exact contents. The upload service binds and
 * guards these; calls from a stale attempt are ignored.
 */
export type CaptionUploadAttempt = {
  reportUploaded(args: {blob: BlobRef}): void
  reportFailure(args: {
    status: {code: UploadErrorCode; retryable: boolean}
    diagnostic: UploadDiagnostic
  }): void
}

/*
 * Workers call these implementations directly. The upload service supplies
 * the production versions from `dependencies.ts`; tests pass fakes by calling
 * a worker themselves or through `__uploadWorkers`. A worker never chooses an
 * implementation.
 */
type UploadBlob = (typeof import('#/lib/api/upload-blob'))['uploadBlob']
/** Reads dimensions from a native file URI or a web data/object URL. */
type GetImageDimensions = (typeof import('#/lib/media/manip'))['getImageDim']

/** Implementations the image worker calls. */
export type ImageUploadDependencies = {
  /** Called only when the item does not already know its dimensions. */
  getImageDimensions: GetImageDimensions
  compressImage: (typeof import('#/lib/media/image/compress'))['compressImage']
  uploadBlob: UploadBlob
  /**
   * Frees the selected compression output. The worker owns it from the moment
   * `compressImage` resolves and calls this once, after its last reader (the
   * upload) settles. Never called for the source. Failures are ignored.
   */
  releaseCompressedImage: (args: {uri: string}) => void | Promise<void>
  /**
   * Gates the memory-heavy phase: the dimension read and compression. A task
   * queued when its signal aborts never runs; a running one keeps its slot
   * until it settles, since neither step can be aborted. Upload runs outside
   * it. Production shares one instance across stores; see `dependencies.ts`.
   * Tests inject their own limiter, never that shared one.
   */
  limitImageCompression: ReturnType<typeof createConcurrencyLimit>
}

/** Implementations the video worker calls. */
export type VideoUploadDependencies = {
  /**
   * Called only for non-GIF sources still missing metadata. Returns scalars
   * only; any URL the probe created is the implementation's to release.
   */
  getVideoMetadata: GetVideoMetadata
  /** GIF dimensions; GIFs never reach the video metadata probe. */
  getImageDimensions: GetImageDimensions
  /** Native file stat for a source whose size is unknown; unused on web. */
  getFileSize: (typeof import('#/lib/media/uriSize'))['getUriSize']
  /** One instance per compression attempt; see `runVideoUpload`. */
  createVideoTelemetry: (typeof import('#/lib/media/video/telemetry'))['createVideoTelemetry']
  /**
   * Android only: a readable copy of a restored draft video, owned by one
   * worker attempt. See `needsReadableCopy`.
   */
  copyVideoToCache: (typeof import('#/features/composer/store/uploads/copyVideoToCache'))['copyVideoToCache']
  compressVideo: (typeof import('#/lib/media/video/compress'))['compressVideo']
  /**
   * Gates compression only; probing and upload run outside it. A video
   * queued when its signal aborts never compresses; a running one keeps its
   * slot until compression settles. Production shares one instance across
   * stores; see `dependencies.ts`.
   */
  limitVideoCompression: ReturnType<typeof createConcurrencyLimit>
  /**
   * The shared helper without its `i18n` argument; production binds the
   * global instance in `dependencies.ts`, so state stays free of copy.
   */
  uploadVideo: (
    args: Omit<
      Parameters<(typeof import('#/lib/media/video/upload'))['uploadVideo']>[0],
      'i18n'
    >,
  ) => ReturnType<(typeof import('#/lib/media/video/upload'))['uploadVideo']>
  /**
   * Deletes a native encoded compression output. The worker calls it only for
   * output it produced (no pass-through reason, no web `bytes`), never for
   * the source, a readable copy, or a pass-through alias. Failures are ignored.
   */
  releaseCompressedVideo: (args: {uri: string}) => void | Promise<void>
  createVideoServiceClient: (typeof import('#/lib/media/video/util'))['createTokenlessVideoServiceClient']
  /** Waits between processing polls; rejects with AbortError on cancellation. */
  sleep: (args: {ms: number; signal: AbortSignal}) => Promise<void>
}

/** Implementations the caption worker calls. */
export type CaptionUploadDependencies = {
  /** Caption files go to the account PDS. */
  uploadBlob: UploadBlob
}

/**
 * A reader's hold on a compression result the upload service retained for
 * retries. The service defers cleanup of the output until every lease is
 * released, even after the entry is retired.
 */
export type CompressedVideoLease = {
  video: CompressedVideo
  /** Drops the entry because its output is unusable; a no-op once retired. */
  invalidate(): void
  /** Ends this reader's use. Idempotent. */
  release(): void
}

/** Delay between video processing status polls. */
const VIDEO_JOB_POLL_INTERVAL_MS = 1500

/**
 * How long status polls may keep failing in a row before the attempt fails,
 * close to the existing composer's 50 failed polls 5s apart. Measured in time,
 * not failures, so it holds whatever the poll interval.
 */
const VIDEO_JOB_POLL_FAILURE_BUDGET_MS = 4 * 60_000

type ImageOptions = UploadRuntime &
  ImageUploadDependencies & {
    attempt: ImageUploadAttempt
    media: PostMediaImage
  }
type VideoOptions = UploadRuntime &
  VideoUploadDependencies & {
    attempt: VideoUploadAttempt
    media: PostMediaVideo
    /** The session's analytics sink for video upload telemetry. */
    metric: AnalyticsContextType['metric']
    /** Set when this attempt retries an earlier one for the same video. */
    retry?: {previousUploadId?: string}
  }
type CaptionOptions = UploadRuntime &
  CaptionUploadDependencies & {
    attempt: CaptionUploadAttempt
    caption: VideoCaption
  }

/**
 * Start the image compression and PDS upload pipeline. Images are always
 * re-encoded with the shared `compressImage` and `IMAGE_SIZE_CONFIG_POSTS`,
 * imported from `#/lib/media/image/compress` rather than `#/state/gallery` so
 * tests need no UI or native modules. An attempt queued behind the
 * compression limit already reports `compressing`.
 */
export function startImageUpload(opts: ImageOptions): UploadTask {
  const controller = new AbortController()
  void runImageUpload({...opts, signal: controller.signal})
  return {cancel: () => controller.abort()}
}

/**
 * Start compression, multipart upload, and processing polling. A retry
 * uploads again rather than resuming the job, reusing a retained compression
 * while its output is still readable.
 *
 * Telemetry reuses `createVideoTelemetry` and the existing composer's
 * `video:upload:*` funnel so both stay comparable. Each attempt that
 * compresses gets its own telemetry and `uploadId`, created after source
 * preparation; a retry that reuses a retained result is a new attempt
 * (`picked`, `retried`) with no compression events. Cancelled work records
 * no failure. Events this composer adds: `prepareFailed` (error class only,
 * since messages can carry local paths), `validationFailed`, `retried`,
 * `captionsFailed`, and `abandoned` (see `UploadTask.cancel`).
 */
export function startVideoUpload(opts: VideoOptions): UploadTask {
  const controller = new AbortController()
  const abandonment = new AbortController()
  void runVideoUpload({
    ...opts,
    signal: controller.signal,
    abandonmentSignal: abandonment.signal,
  })
  return {
    cancel: ({abandoned} = {}) => {
      /* Telemetry records the phase it was in, so abandon first. */
      if (abandoned) abandonment.abort(abandoned)
      controller.abort()
    },
  }
}

/**
 * Upload one caption file. It is independent of its video's upload, so the
 * store can start, replace, or retry captions without touching video work.
 */
export function startCaptionUpload(opts: CaptionOptions): UploadTask {
  const controller = new AbortController()
  void runCaptionUpload({...opts, signal: controller.signal})
  return {cancel: () => controller.abort()}
}

async function runCaptionUpload({
  attempt,
  caption,
  pdsClient,
  uploadBlob,
  signal,
}: CaptionOptions & {signal: AbortSignal}) {
  try {
    const {blob} = await uploadBlob(
      pdsClient,
      new Blob([caption.content], {type: 'text/vtt'}),
      'text/vtt',
      signal,
    )
    if (signal.aborted) return
    attempt.reportUploaded({blob})
  } catch (error) {
    if (signal.aborted) return
    const {code, retryable, kind} = classifyUploadError({
      error,
      mediaKind: 'caption',
    })
    attempt.reportFailure({
      status: {code, retryable},
      diagnostic: {kind, cause: error},
    })
  }
}

async function runImageUpload({
  signal,
  ...opts
}: ImageOptions & {signal: AbortSignal}) {
  const {
    attempt,
    media,
    pdsClient,
    getImageDimensions,
    compressImage,
    uploadBlob,
    releaseCompressedImage,
    limitImageCompression,
  } = opts
  /*
   * Owned from the moment compressImage resolves, wherever the attempt ends.
   * The limiter settles only after a running task does, so this finally runs
   * after a late compression result and after any started upload.
   */
  let output: {path: string} | undefined
  try {
    attempt.reportStatus({status: {state: 'uploading', phase: 'compressing'}})

    /*
     * Neither the dimension read nor compressImage has a cancellation hook.
     * Cancellation is therefore logical here: late results are ignored and no
     * later step starts after abort. The limiter keeps a canceled running
     * attempt's slot until its work settles, so it still counts against the
     * cap. The upload below runs outside the slot.
     */
    const compressed = await limitImageCompression({
      signal,
      task: async () => {
        const {source, metadata} = await prepareImageSource({
          media,
          getImageDimensions,
        })
        throwIfAborted({signal})
        attempt.setSourceMetadata({metadata})
        if (!validDimensions(source)) {
          throw new MediaValidationError('invalid-image-dimensions')
        }
        const image: ComposerImage = {
          alt: media.altText,
          source: {
            id: media.id,
            path: source.uri,
            width: source.width,
            height: source.height,
            /* compressImage always re-encodes and does not read the source type. */
            mime: source.mimeType ?? 'image/jpeg',
          },
        }
        const result = await compressImage(image, IMAGE_SIZE_CONFIG_POSTS)
        output = result
        throwIfAborted({signal})
        const prepared = {
          width: result.width,
          height: result.height,
          mimeType: result.mime,
          aspectRatio: {width: result.width, height: result.height},
          size: result.size,
        }
        attempt.setCompressionResult({prepared})
        return result
      },
    })
    throwIfAborted({signal})
    attempt.reportStatus({status: {state: 'uploading', phase: 'uploading'}})
    const result = await uploadBlob(
      pdsClient,
      compressed.path,
      compressed.mime,
      signal,
    )
    throwIfAborted({signal})
    attempt.reportStatus({status: {state: 'uploaded', blob: result.blob}})
  } catch (error) {
    if (signal.aborted) return
    attempt.reportFailure(failureReport({error, mediaKind: 'image'}))
  } finally {
    if (output) {
      const {path} = output
      releaseQuietly(() => releaseCompressedImage({uri: path}))
    }
  }
}

/** What the failure handler needs to know about an attempt in flight. */
type VideoFailureContext = {
  /** Which phase an error belongs to. */
  stage?: VideoStage
  /**
   * Starts once the source is prepared, since the instance reads source
   * metadata only when it is created. Failures before it exists report
   * `prepareFailed` directly.
   */
  telemetry?: VideoTelemetry
}

/**
 * What an attempt must clean up. Entries are cleared as the upload service
 * takes them over or they are released; see `releaseVideoResources`.
 */
type VideoResources = {
  /** The lease on the retained compression result; must not outlive its use. */
  lease?: CompressedVideoLease
  /** Deletes the Android readable copy this attempt made. */
  releaseCopy?: () => void
  /** Deletes a native encoded output this attempt produced. */
  releaseOutput?: () => void
}

/** The attempt's reusable inputs, shared by the compression sub-steps. */
type ObtainVideoArgs = Pick<
  VideoOptions,
  'attempt' | 'media' | 'metric' | 'retry'
> &
  Pick<
    VideoUploadDependencies,
    | 'getVideoMetadata'
    | 'getImageDimensions'
    | 'getFileSize'
    | 'copyVideoToCache'
    | 'createVideoTelemetry'
    | 'compressVideo'
    | 'limitVideoCompression'
    | 'releaseCompressedVideo'
  > & {
    signal: AbortSignal
    abandonmentSignal: AbortSignal
    failure: VideoFailureContext
  }

async function runVideoUpload({
  signal,
  abandonmentSignal,
  ...opts
}: VideoOptions & {signal: AbortSignal; abandonmentSignal: AbortSignal}) {
  const {attempt, media, pdsClient, pdsUrl, metric} = opts
  const failure: VideoFailureContext = {}
  let obtained: Awaited<ReturnType<typeof obtainCompressedVideo>> | undefined
  try {
    obtained = await obtainCompressedVideo({
      attempt,
      media,
      metric,
      retry: opts.retry,
      getVideoMetadata: opts.getVideoMetadata,
      getImageDimensions: opts.getImageDimensions,
      getFileSize: opts.getFileSize,
      copyVideoToCache: opts.copyVideoToCache,
      createVideoTelemetry: opts.createVideoTelemetry,
      compressVideo: opts.compressVideo,
      limitVideoCompression: opts.limitVideoCompression,
      releaseCompressedVideo: opts.releaseCompressedVideo,
      signal,
      abandonmentSignal,
      failure,
    })
    const blob = await uploadAndProcessVideo({
      video: obtained.video,
      telemetry: obtained.telemetry,
      attempt,
      signal,
      failure,
      pdsClient,
      pdsUrl,
      uploadVideo: opts.uploadVideo,
      createVideoServiceClient: opts.createVideoServiceClient,
      sleep: opts.sleep,
    })
    /* Register the blob's telemetry before the item can be published. */
    attempt.setVideoTelemetry({telemetry: obtained.telemetry, blob})
    throwIfAborted({signal})
    attempt.reportStatus({status: {state: 'uploaded', blob}})
  } catch (error) {
    if (signal.aborted) {
      /*
       * Abandonment already ended the trace through its own signal; this
       * ends it for a silent cancel. Either way it records no failure.
       */
      failure.telemetry?.cancelled()
      return
    }
    reportVideoFailure({
      stage: failure.stage,
      error,
      telemetry: failure.telemetry,
      media,
      metric,
    })
    attempt.reportFailure(failureReport({error, mediaKind: 'video'}))
  } finally {
    /*
     * Runs once the attempt settles, including after cancellation, so the
     * copy outlives compression and upload (a pass-through returns its URI).
     */
    obtained?.release()
  }
}

/**
 * Reuses a retained compression or compresses fresh. `release` is idempotent
 * and frees the lease, the readable copy, and any output this attempt still
 * owns. When this throws, everything it acquired is already released.
 */
async function obtainCompressedVideo({
  failure,
  ...args
}: ObtainVideoArgs): Promise<{
  video: CompressedVideo
  telemetry: VideoTelemetry
  release: () => void
}> {
  const {attempt, media, signal, getFileSize} = args
  const resources: VideoResources = {}
  const release = () => releaseVideoResources({resources})
  try {
    attempt.reportStatus({status: {state: 'uploading', phase: 'validating'}})
    /*
     * Reuse the compression result an earlier attempt retained. Native
     * output is a file that may have been removed since, so confirm it
     * still reads; if not, drop the entry and compress once, below.
     */
    resources.lease = attempt.acquireCompressedVideo()
    if (
      resources.lease &&
      !(await isOutputReadable({video: resources.lease.video, getFileSize}))
    ) {
      resources.lease.invalidate()
      releaseVideoResources({resources})
    }
    throwIfAborted({signal})
    if (!resources.lease) {
      const fresh = await compressVideoFresh({...args, failure, resources})
      return {...fresh, release}
    }
    /*
     * No source preparation: the item already holds the metadata the first
     * attempt resolved, and no compressor ran, so this attempt reports no
     * compression or probe events.
     */
    const {video} = resources.lease
    const telemetry = startVideoTelemetry({
      ...args,
      asset: videoAssetFromMedia({media}),
      failure,
    })
    failure.stage = 'upload'
    telemetry.uploadStarted(video.size)
    validateCompressedVideo({video})
    return {video, telemetry, release}
  } catch (error) {
    release()
    throw error
  }
}

/**
 * Prepares the source, compresses it, and retains the result for later
 * attempts. Whatever it acquires is recorded in `resources`.
 */
async function compressVideoFresh({
  failure,
  resources,
  ...args
}: ObtainVideoArgs & {resources: VideoResources}): Promise<{
  video: CompressedVideo
  telemetry: VideoTelemetry
}> {
  const {
    attempt,
    media,
    signal,
    getVideoMetadata,
    getImageDimensions,
    getFileSize,
    copyVideoToCache,
    compressVideo,
    limitVideoCompression,
    releaseCompressedVideo,
  } = args
  /*
   * The item keeps its original URI and durable local ref; only this
   * attempt reads the copy, and a retry makes its own.
   */
  let source = media
  if (needsReadableCopy({media})) {
    failure.stage = 'copy'
    const copy = await copyVideoToCache({
      uri: media.uri,
      mimeType: media.mimeType,
    })
    resources.releaseCopy = copy.release
    throwIfAborted({signal})
    source = {...media, uri: copy.uri}
  }
  failure.stage = 'metadata'
  const {asset, metadata} = await prepareVideoSource({
    media: source,
    getVideoMetadata,
    getImageDimensions,
    getFileSize,
  })
  throwIfAborted({signal})
  attempt.setSourceMetadata({metadata})
  /*
   * Telemetry outlives this attempt, so it gets scalars only; the asset
   * carries the source File, which only the compressor needs.
   */
  const telemetry = startVideoTelemetry({
    ...args,
    asset: scalarVideoAsset({asset}),
    failure,
  })
  failure.stage = 'validate'
  validateVideoSource({asset})

  attempt.reportStatus({status: {state: 'uploading', phase: 'compressing'}})
  failure.stage = 'compress'
  const video = await limitVideoCompression({
    signal,
    task: () => {
      /* Started here so queue time is not counted as compression. */
      telemetry.compressStarted()
      return compressVideo(asset, {
        signal,
        /* The compressor probes the source again only for this event. */
        onProbe: probed => telemetry.probed(probed),
        onProgress: progress => {
          if (!signal.aborted) {
            attempt.reportStatus({
              status: {state: 'uploading', phase: 'compressing', progress},
            })
          }
        },
      })
    },
  })
  const {uri: outputUri} = video
  if (isNativeEncodedOutput({video, sourceUris: [source.uri, media.uri]})) {
    resources.releaseOutput = () =>
      releaseQuietly(() => releaseCompressedVideo({uri: outputUri}))
  }
  throwIfAborted({signal})
  if (video.passthroughReason) {
    telemetry.compressSkipped({
      size: video.size,
      mimeType: video.mimeType,
      skipReason: video.passthroughReason,
    })
  } else {
    telemetry.compressCompleted({size: video.size, mimeType: video.mimeType})
  }

  /*
   * The existing composer has no client-side size check here; an oversized
   * native output fails at upload, so report it there.
   */
  failure.stage = 'upload'
  telemetry.uploadStarted(video.size)
  validateCompressedVideo({video})
  attempt.setCompressionResult({
    prepared: {
      size: video.size,
      mimeType: video.mimeType,
      /* Source display dimensions; the CompressedVideo contract has none. */
      width: asset.width,
      height: asset.height,
      aspectRatio: {width: asset.width, height: asset.height},
    },
  })
  retainVideoResult({
    attempt,
    video,
    aliasesSource: video.uri === source.uri,
    resources,
  })
  return {video, telemetry}
}

/**
 * Creates the attempt's telemetry and records it with the upload service,
 * then reports the pick and any retry.
 */
function startVideoTelemetry({
  asset,
  attempt,
  createVideoTelemetry,
  abandonmentSignal,
  metric,
  retry,
  failure,
}: Pick<
  ObtainVideoArgs,
  'attempt' | 'createVideoTelemetry' | 'metric' | 'retry'
> & {
  asset: ImagePickerAsset
  abandonmentSignal: AbortSignal
  failure: VideoFailureContext
}) {
  const telemetry = createVideoTelemetry({
    asset,
    signal: abandonmentSignal,
    metric,
  })
  failure.telemetry = telemetry
  attempt.setVideoTelemetry({telemetry})
  telemetry.picked()
  if (retry) telemetry.retried(retry)
  return telemetry
}

/**
 * Retains a finished, validated result for later attempts, and hands the
 * upload service whatever it must clean up with the entry. A pass-through that
 * returns the readable copy's URI needs the copy for as long as the entry
 * lives, so the service takes over releasing it. Likewise the service deletes a
 * native encoded output with the entry, once its last reader is done. An
 * encoded output does not alias the copy, which this attempt still releases.
 * Whatever the service does not take over stays in `resources`.
 */
function retainVideoResult({
  attempt,
  video,
  aliasesSource,
  resources,
}: {
  attempt: VideoUploadAttempt
  video: CompressedVideo
  /** Whether the output is the source URI, which may be the readable copy. */
  aliasesSource: boolean
  resources: VideoResources
}) {
  const aliasesCopy = !!resources.releaseCopy && aliasesSource
  const lease = attempt.retainCompressedVideo({
    video,
    release: aliasesCopy ? resources.releaseCopy : resources.releaseOutput,
  })
  if (!lease) return
  resources.lease = lease
  if (aliasesCopy) resources.releaseCopy = undefined
  else resources.releaseOutput = undefined
}

/**
 * Releases everything in `resources`, once. Cleanup must not fail the upload,
 * and a leftover cache file is harmless.
 */
function releaseVideoResources({resources}: {resources: VideoResources}) {
  const {lease, releaseCopy, releaseOutput} = resources
  resources.lease = undefined
  resources.releaseCopy = undefined
  resources.releaseOutput = undefined
  try {
    lease?.release()
  } catch {
    /* Cleanup must not fail the upload. */
  }
  try {
    releaseCopy?.()
  } catch {
    /* A leftover cache file is harmless. */
  }
  /* Already quiet; see `releaseQuietly`. */
  releaseOutput?.()
}

/** Uploads compressed bytes and polls the processing job. */
async function uploadAndProcessVideo({
  video,
  telemetry,
  attempt,
  signal,
  failure,
  pdsClient,
  pdsUrl,
  uploadVideo,
  createVideoServiceClient,
  sleep,
}: Pick<VideoOptions, 'attempt' | 'pdsClient' | 'pdsUrl'> &
  Pick<
    VideoUploadDependencies,
    'uploadVideo' | 'createVideoServiceClient' | 'sleep'
  > & {
    video: CompressedVideo
    telemetry: VideoTelemetry
    signal: AbortSignal
    failure: VideoFailureContext
  }): Promise<BlobRef> {
  attempt.reportStatus({
    status: {state: 'uploading', phase: 'uploading', progress: 0},
  })
  const uploadResult = await uploadVideo({
    video,
    client: pdsClient,
    dispatchUrl: pdsUrl,
    signal,
    setProgress: progress => {
      if (!signal.aborted) {
        attempt.reportStatus({
          status: {state: 'uploading', phase: 'uploading', progress},
        })
      }
    },
  })
  throwIfAborted({signal})
  /*
   * Like the existing composer, an upload that returns an already finished
   * job still records the processing phase.
   */
  telemetry.uploadCompleted(uploadResult.jobId)
  failure.stage = 'processing'
  telemetry.processingStarted(uploadResult.jobId)
  if (uploadResult.state === 'JOB_STATE_FAILED') {
    throw new VideoJobError(
      uploadResult.error ?? 'Video failed to process',
      uploadResult.failureCode,
    )
  }
  /*
   * The blob always comes from polling, even when the upload already reports
   * a completed job. The upload response is untyped JSON, so its blob has
   * `ref: {$link}` rather than a `BlobRef`; only the lex client decodes a
   * valid one. The first poll of a finished job returns right away.
   */
  if (!uploadResult.jobId)
    throw new VideoJobError('Video upload did not return a job')
  const blob = await pollVideoJob({
    jobId: uploadResult.jobId,
    signal,
    createVideoServiceClient,
    sleep,
    attempt,
  })
  throwIfAborted({signal})
  telemetry.processingCompleted()
  failure.stage = undefined
  return blob
}

/**
 * Runs a cleanup dependency without letting it throw or reject into the
 * operation whose outcome it must not change.
 */
function releaseQuietly(release: () => void | Promise<void>) {
  try {
    void Promise.resolve(release()).catch(() => {})
  } catch {
    /* A leftover file or URL is harmless; it must not fail the upload. */
  }
}

/**
 * A native compressor output that is a new file this worker owns: re-encoded
 * (no pass-through reason) and file-backed (no web `bytes`). Pass-through and
 * GIF results alias the source or its readable copy, and web output keeps its
 * `uri` as the original source. An output at a source URI is never ours, even
 * without a pass-through reason, so its cleanup can never delete the source.
 */
function isNativeEncodedOutput({
  video,
  sourceUris,
}: {
  video: CompressedVideo
  sourceUris: string[]
}) {
  return (
    !video.passthroughReason && !video.bytes && !sourceUris.includes(video.uri)
  )
}

/** Source metadata without the `File`, for telemetry that outlives the attempt. */
function scalarVideoAsset({
  asset,
}: {
  asset: ImagePickerAsset
}): ImagePickerAsset {
  return {
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    mimeType: asset.mimeType,
    duration: asset.duration,
    fileSize: asset.fileSize,
  }
}

/**
 * Whether a retained output can still be read. Web output lives in memory.
 * Native output is a file, perhaps a compressor temp file, that the system may
 * have removed; a size that no longer matches means it is truncated.
 */
async function isOutputReadable({
  video,
  getFileSize,
}: {
  video: CompressedVideo
  getFileSize: VideoUploadDependencies['getFileSize']
}) {
  if (IS_WEB) return true
  try {
    return (await getFileSize(video.uri)) === video.size
  } catch {
    return false
  }
}

/**
 * The upload-output size limit applies to what compression produced, on first
 * and reused attempts alike.
 */
function validateCompressedVideo({video}: {video: CompressedVideo}) {
  if (video.size > VIDEO_MAX_SIZE) throw new VideoTooLargeError()
}

/**
 * Builds the telemetry asset for a reused attempt from the metadata the item
 * resolved earlier.
 */
function videoAssetFromMedia({
  media,
}: {
  media: PostMediaVideo
}): ImagePickerAsset {
  return {
    uri: media.uri,
    mimeType: media.mimeType,
    width: media.width ?? 0,
    height: media.height ?? 0,
    duration: media.duration,
    fileSize: media.fileSize ?? media.file?.size,
  }
}

/**
 * Restored Android draft videos are read through a simple-named cache copy,
 * like the existing composer's draft restore; see `copyVideoToCache`. Only
 * restored items carry a local ref, and other sources are read directly.
 */
function needsReadableCopy({media}: {media: PostMediaVideo}) {
  return IS_ANDROID && !!media.localRefPath
}

/** Where a video attempt was when it failed, for its telemetry event. */
type VideoStage =
  'copy' | 'metadata' | 'validate' | 'compress' | 'upload' | 'processing'

/** Report a failed attempt to the telemetry event for the stage it failed in. */
function reportVideoFailure({
  stage,
  error,
  telemetry,
  media,
  metric,
}: {
  stage: VideoStage | undefined
  error: unknown
  telemetry: VideoTelemetry | undefined
  media: PostMediaVideo
  metric: AnalyticsContextType['metric']
}) {
  switch (stage) {
    case 'copy':
    case 'metadata':
      metric('video:upload:prepareFailed', {
        step: stage,
        restored: !!media.localRefPath,
        sourceMimeType: media.mimeType,
        errorClass: errorClass(error),
      })
      return
    case 'validate': {
      const code = videoValidationFailure({error})
      if (code) telemetry?.validationFailed(code)
      return
    }
    case 'compress':
      return telemetry?.compressFailed(error)
    case 'upload':
      return telemetry?.uploadFailed(error)
    case 'processing':
      return telemetry?.processingFailed(error)
  }
}

function videoValidationFailure({
  error,
}: {
  error: unknown
}): VideoValidationFailure | undefined {
  if (error instanceof VideoTooLargeError) return 'video-too-large'
  if (!(error instanceof MediaValidationError)) return undefined
  switch (error.code) {
    case 'unsupported-video-format':
    case 'invalid-video-dimensions':
    case 'video-too-long':
      return error.code
  }
  return undefined
}

/**
 * Checks the source before compression. Upload-output limits (format and
 * `VIDEO_MAX_SIZE`) only apply here where compression cannot change the
 * source; otherwise they are enforced on the compressed output.
 *
 * - Native transcodes any non-GIF video to an acceptable format and compresses
 *   large sources, so only the source kind is checked.
 * - Web may pass the source through unchanged (small files, no WebCodecs, or
 *   compression failure), so the upload MIME allowlist still applies. The web
 *   compressor enforces the size limit on its pass-through output itself.
 * - GIFs are never compressed on either platform, so their source size is
 *   the output size.
 */
function validateVideoSource({asset}: {asset: ImagePickerAsset}) {
  const {mimeType} = asset
  const isGif = mimeType === 'image/gif'
  const isAcceptableFormat =
    !!mimeType && SUPPORTED_MIME_TYPES.includes(mimeType as never)
  const isTranscodable = !IS_WEB && !!mimeType?.startsWith('video/')
  if (!isAcceptableFormat && !isTranscodable) {
    throw new MediaValidationError('unsupported-video-format')
  }
  if (!validDimensions(asset)) {
    throw new MediaValidationError('invalid-video-dimensions')
  }
  if (asset.duration != null && asset.duration > VIDEO_MAX_DURATION_MS) {
    throw new MediaValidationError('video-too-long')
  }
  const sourceSize = asset.fileSize ?? asset.file?.size
  if (isGif && sourceSize != null && sourceSize > VIDEO_MAX_SIZE) {
    throw new VideoTooLargeError()
  }
}

async function pollVideoJob({
  jobId,
  signal,
  createVideoServiceClient,
  sleep,
  attempt,
}: Pick<VideoUploadDependencies, 'createVideoServiceClient' | 'sleep'> & {
  jobId: string
  signal: AbortSignal
  attempt: VideoUploadAttempt
}): Promise<BlobRef> {
  const client = createVideoServiceClient()
  /** When the current run of failed polls began; unset after a good poll. */
  let failingSince: number | undefined
  while (true) {
    throwIfAborted({signal})
    try {
      const response = await client.call(
        app.bsky.video.getJobStatus,
        {jobId},
        {signal},
      )
      const status = response.jobStatus
      if (status.state === 'JOB_STATE_COMPLETED') {
        if (!status.blob)
          throw new VideoJobError('Completed video did not return a blob')
        return status.blob
      }
      if (status.state === 'JOB_STATE_FAILED') {
        throw new VideoJobError(
          status.error ?? 'Video failed to process',
          status.failureCode,
        )
      }
      failingSince = undefined
      attempt.reportStatus({
        status: {
          state: 'uploading',
          phase: 'processing',
          progress: status.progress == null ? undefined : status.progress / 100,
        },
      })
    } catch (error) {
      if (signal.aborted || isComposerCancellation({cause: error})) throw error
      if (error instanceof VideoJobError) throw error
      failingSince ??= Date.now()
      if (Date.now() - failingSince >= VIDEO_JOB_POLL_FAILURE_BUDGET_MS) {
        throw error
      }
    }
    await sleep({ms: VIDEO_JOB_POLL_INTERVAL_MS, signal})
  }
}

/** What a worker hands `attempt.reportFailure`, from one classification. */
function failureReport({
  error,
  mediaKind,
}: {
  error: unknown
  mediaKind: 'image' | 'video'
}): {
  status: Extract<UploadStatus, {state: 'failed'}>
  diagnostic: UploadDiagnostic
} {
  const {code, retryable, kind, detail, failureCode} = classifyUploadError({
    error,
    mediaKind,
  })
  return {
    status: {
      state: 'failed',
      code,
      retryable,
      ...(detail !== undefined && {detail}),
      ...(failureCode !== undefined && {failureCode}),
    },
    diagnostic: {kind, cause: error},
  }
}

function throwIfAborted({signal}: {signal: AbortSignal}) {
  if (signal.aborted) throw new AbortError()
}
