import {type BlobRef} from '@atproto/lex'

import {errorClass, type VideoTelemetry} from '#/lib/media/video/telemetry'
import {
  type VideoAbandonReason,
  type VideoRestartReason,
} from '#/lib/media/video/types'
import {type AnalyticsContextType} from '#/analytics'
import {type ThreadPlan} from '#/features/composer/planner'
import {isCaptionUploadFor} from '#/features/composer/store/captions'
import {
  type CaptionUpload,
  type PostMediaImage,
  type PostMediaVideo,
  type PreparedImage,
  type PreparedVideo,
  type ResolvedSourceMetadata,
  type UploadDiagnostic,
  type UploadRuntime,
  type UploadStatus,
  type VideoCaption,
} from '#/features/composer/store/types'
import {createRetainedCompressionCache} from '#/features/composer/store/uploads/createRetainedCompressionCache'
import {
  captionUploadDependencies,
  imageUploadDependencies,
  videoUploadDependencies,
} from '#/features/composer/store/uploads/dependencies'
import {
  type CompressedVideoLease,
  startCaptionUpload,
  startImageUpload,
  startVideoUpload,
  type UploadAttempt,
  type UploadTask,
  type UploadWorkerOverrides,
} from '#/features/composer/store/uploads/workers'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

/**
 * What a current upload attempt tells its owner. The service has already
 * done its own bookkeeping (freed the id, retired compression, registered
 * telemetry) by the time one is delivered.
 */
export type UploadUpdate =
  | {
      type: 'status'
      postId: string
      mediaId: string
      status: Exclude<UploadStatus, {state: 'failed'}>
    }
  | {
      type: 'failure'
      postId: string
      mediaId: string
      status: Extract<UploadStatus, {state: 'failed'}>
      diagnostic: UploadDiagnostic
    }
  | {
      type: 'source-metadata'
      postId: string
      mediaId: string
      metadata: ResolvedSourceMetadata
    }
  | {
      type: 'image-compression-result'
      postId: string
      mediaId: string
      prepared: PreparedImage
    }
  | {
      type: 'video-compression-result'
      postId: string
      mediaId: string
      prepared: PreparedVideo
    }
  | {
      /** A caption upload settled; `upload` carries the contents it was for. */
      type: 'caption-upload'
      postId: string
      mediaId: string
      upload: Exclude<CaptionUpload, {state: 'uploading'}>
      /** Present for a failure, like `failure` updates. */
      diagnostic?: UploadDiagnostic
    }
  /** A worker threw while starting. The service rethrows after emitting. */
  | {type: 'start-failed'; postId: string; mediaId: string; cause: unknown}

/**
 * Runs eager media uploads for one composer session: attempt lifetimes,
 * retained video compression, and video telemetry identity. Callers decide
 * when to start and stop; every effect on the composition arrives through
 * `onUpdate`, and only from the attempt currently registered for that media.
 */
export type UploadService = {
  /**
   * Starts an attempt for this item. Does nothing while an attempt for the
   * id is running or after `destroy`. A synchronous worker throw cleans up
   * the registration, emits `start-failed` if the attempt is still current,
   * then rethrows.
   */
  start(args: {
    postId: string
    item: PostMediaImage | PostMediaVideo
    restartReason?: VideoRestartReason
  }): void
  /** Stops the running attempt. Retained compression stays for a retry. */
  cancel(args: {mediaId: string; abandoned?: VideoAbandonReason}): void
  /**
   * Uploads one caption's exact contents. Does nothing while an upload of the
   * same video, language, and content is running, or after `destroy`.
   * Independent of the video's own attempt.
   */
  startCaption(args: {
    postId: string
    mediaId: string
    caption: VideoCaption
  }): void
  /**
   * Stops this video's caption uploads whose contents are not in `keep`. Only
   * saves work: a late result for edited contents could never be used anyway.
   */
  cancelCaptions(args: {
    mediaId: string
    keep: ReadonlyArray<VideoCaption>
  }): void
  /**
   * The item left the composition: cancels it and its captions and drops
   * everything kept for it. Captured plans can still report publication.
   */
  forget(args: {mediaId: string; abandoned?: VideoAbandonReason}): void
  /**
   * Reports the videos a successful write published, through the telemetry of
   * the attempt that uploaded each one. Call only after the writer succeeds,
   * never for an uncertain outcome. Videos are matched by the uploaded blob
   * the plan embeds, so later edits cannot misattribute them, and each
   * reports once. Publication already happened, so this works after `destroy`.
   */
  reportPublished(args: {plan: ThreadPlan}): void
  /**
   * Reports a write that was sent but may not have committed. Call only when
   * the writer rejects after dispatch, not for a precondition failure
   * (`WritePreconditionError`) or a 4xx refusal
   * (`WriteRejectedError`). The videos stay publishable, since
   * a later reconciliation may find the posts.
   */
  reportPublishUncertain(args: {plan: ThreadPlan; cause: unknown}): void
  /**
   * A hold on the video's compressed output file, if one is kept: a native
   * encoded output, including after upload. Web output lives in memory and a
   * pass-through is the source, so neither is offered. The file stays readable until the holder releases it, even if
   * the item is removed meanwhile.
   */
  leaseCompressedVideoFile(args: {
    mediaId: string
  }): CompressedVideoLease | undefined
  /**
   * Cancels everything and drops retained state. Idempotent. Publication
   * reporting keeps working.
   */
  destroy(args?: {abandoned?: VideoAbandonReason}): void
}

/** The uploaded video blob a planned post record embeds, if any. */
function embeddedVideoBlob({
  embed,
}: {
  embed: ThreadPlan['posts'][number]['record']['embed']
}): BlobRef | undefined {
  if (bsky.isType(app.bsky.embed.video.main, embed)) return embed.video
  if (
    bsky.isType(app.bsky.embed.recordWithMedia.main, embed) &&
    bsky.isType(app.bsky.embed.video.main, embed.media)
  ) {
    return embed.media.video
  }
  return undefined
}

export function createUploadService({
  pdsClient,
  pdsUrl,
  metric,
  onUpdate,
  __uploadWorkers,
}: UploadRuntime & {
  /** The session's analytics sink for video telemetry and publication. */
  metric: AnalyticsContextType['metric']
  onUpdate: (update: UploadUpdate) => void
  /**
   * Test-only worker seam; never selected implicitly in production. Wrap the
   * real worker to run it with fake dependencies.
   */
  __uploadWorkers?: UploadWorkerOverrides
}): UploadService {
  let destroyed = false
  /** Cancellation handles belong to the session, not its published snapshots. */
  const tasks = new Map<string, UploadTask>()
  /**
   * Telemetry for uploaded videos, keyed by their blob, until a write
   * publishes them. Weak keys drop entries whose blob nothing references.
   */
  const publishableVideos = new WeakMap<BlobRef, VideoTelemetry>()
  const compression = createRetainedCompressionCache()
  /**
   * The latest attempt's telemetry per video. Restarts link to its uploadId
   * and caption failures report through it. Kept across retries; cleared on
   * forget and destroy.
   */
  const videoTelemetries = new Map<string, VideoTelemetry>()
  /** Running caption uploads, keyed by video and exact contents. */
  const captionTasks = new Map<
    string,
    {mediaId: string; caption: VideoCaption; task: UploadTask}
  >()

  function cancel({
    mediaId,
    abandoned,
  }: {
    mediaId: string
    abandoned?: VideoAbandonReason
  }) {
    const task = tasks.get(mediaId)
    tasks.delete(mediaId)
    task?.cancel({abandoned})
  }

  function start({
    postId,
    item,
    restartReason,
  }: {
    postId: string
    item: PostMediaImage | PostMediaVideo
    restartReason?: VideoRestartReason
  }) {
    const mediaId = item.id
    if (destroyed || tasks.has(mediaId)) return

    /*
     * Register ownership before invoking a worker. The real workers report
     * their first phase ('compressing' or 'validating') synchronously, before
     * their first await and before returning a handle. That report notifies
     * the owner, so callbacks must not close over an uninitialised task, and
     * cancellation can be requested before `started` is assigned.
     */
    let started: UploadTask | undefined
    let cancelled: {abandoned?: VideoAbandonReason} | undefined
    const registered: UploadTask = {
      cancel(options = {}) {
        cancelled = options
        started?.cancel(options)
      },
    }
    tasks.set(mediaId, registered)
    /* Calls from a worker the service has since retired or destroyed are ignored. */
    const isCurrent = () => !destroyed && tasks.get(mediaId) === registered
    const attempt: UploadAttempt = {
      reportStatus: ({status}) => {
        if (!isCurrent()) return
        if (status.state === 'uploaded') {
          tasks.delete(mediaId)
          /*
           * A native encoded output file stays until the item leaves or the
           * session ends, so a draft save can store it instead of the larger
           * source. Web output is a memory buffer that drafts never use, and
           * a pass-through is just the source; free both.
           */
          const file = leaseCompressedVideoFile({mediaId})
          if (file) file.release()
          else compression.retire({mediaId})
        }
        onUpdate({type: 'status', postId, mediaId, status})
      },
      reportFailure: ({status, diagnostic}) => {
        if (!isCurrent()) return
        cancel({mediaId})
        /* Nothing can retry a failure that is not retryable. */
        if (!status.retryable) compression.retire({mediaId})
        onUpdate({type: 'failure', postId, mediaId, status, diagnostic})
      },
      setSourceMetadata: ({metadata}) => {
        if (isCurrent()) {
          onUpdate({type: 'source-metadata', postId, mediaId, metadata})
        }
      },
    }
    const runtime = {pdsClient, pdsUrl}
    try {
      started =
        item.kind === 'image'
          ? (__uploadWorkers?.startImageUpload ?? startImageUpload)({
              ...runtime,
              ...imageUploadDependencies,
              media: item,
              attempt: {
                ...attempt,
                setCompressionResult: ({prepared}) => {
                  if (isCurrent()) {
                    onUpdate({
                      type: 'image-compression-result',
                      postId,
                      mediaId,
                      prepared,
                    })
                  }
                },
              },
            })
          : (__uploadWorkers?.startVideoUpload ?? startVideoUpload)({
              ...runtime,
              ...videoUploadDependencies,
              media: item,
              metric,
              restart: restartReason && {
                reason: restartReason,
                previousUploadId: videoTelemetries.get(mediaId)?.uploadId,
              },
              attempt: {
                ...attempt,
                setCompressionResult: ({prepared}) => {
                  if (isCurrent()) {
                    onUpdate({
                      type: 'video-compression-result',
                      postId,
                      mediaId,
                      prepared,
                    })
                  }
                },
                acquireCompressedVideo: () => {
                  if (!isCurrent()) return undefined
                  return compression.lease({mediaId})
                },
                retainCompressedVideo: ({video, release}) => {
                  if (!isCurrent()) return undefined
                  return compression.retain({mediaId, video, release})
                },
                setVideoTelemetry: ({telemetry, blob}) => {
                  if (!isCurrent()) return
                  videoTelemetries.set(mediaId, telemetry)
                  if (blob) publishableVideos.set(blob, telemetry)
                },
              },
            })
      /*
       * The owner notified by that first report may remove the item or
       * destroy the session, cancelling `registered` while `started` is still
       * undefined. The ownership guards above already ignore the worker's
       * later reports, but only its own handle aborts it: without this, an
       * image would still be uploaded after compression and a video would go
       * on to compress and upload.
       */
      if (cancelled) started.cancel(cancelled)
    } catch (cause) {
      if (isCurrent()) {
        cancel({mediaId})
        onUpdate({type: 'start-failed', postId, mediaId, cause})
      }
      throw cause
    }
  }

  function startCaption({
    postId,
    mediaId,
    caption,
  }: {
    postId: string
    mediaId: string
    caption: VideoCaption
  }) {
    const key = JSON.stringify([mediaId, caption.lang, caption.content])
    if (destroyed || captionTasks.has(key)) return

    /* Registered before the worker runs, like `start`, for the same reasons. */
    let started: UploadTask | undefined
    let cancelled = false
    const registered = {
      mediaId,
      caption: {...caption},
      task: {
        cancel() {
          cancelled = true
          started?.cancel()
        },
      },
    }
    captionTasks.set(key, registered)
    const isCurrent = () => !destroyed && captionTasks.get(key) === registered
    try {
      started = (__uploadWorkers?.startCaptionUpload ?? startCaptionUpload)({
        pdsClient,
        pdsUrl,
        ...captionUploadDependencies,
        caption: registered.caption,
        attempt: {
          reportUploaded: ({blob}) => {
            if (!isCurrent()) return
            captionTasks.delete(key)
            onUpdate({
              type: 'caption-upload',
              postId,
              mediaId,
              upload: {...registered.caption, state: 'uploaded', blob},
            })
          },
          reportFailure: ({status, diagnostic}) => {
            if (!isCurrent()) return
            captionTasks.delete(key)
            videoTelemetries.get(mediaId)?.captionsFailed(diagnostic.cause)
            onUpdate({
              type: 'caption-upload',
              postId,
              mediaId,
              upload: {...registered.caption, state: 'failed', ...status},
              diagnostic,
            })
          },
        },
      })
      if (cancelled) started.cancel()
    } catch (cause) {
      if (isCurrent()) {
        captionTasks.delete(key)
        onUpdate({type: 'start-failed', postId, mediaId, cause})
      }
      throw cause
    }
  }

  function cancelCaptions({
    mediaId,
    keep,
  }: {
    mediaId: string
    keep: ReadonlyArray<VideoCaption>
  }) {
    for (const [key, entry] of captionTasks) {
      if (entry.mediaId !== mediaId) continue
      if (
        keep.some(caption =>
          isCaptionUploadFor({upload: entry.caption, caption}),
        )
      ) {
        continue
      }
      captionTasks.delete(key)
      entry.task.cancel()
    }
  }

  function leaseCompressedVideoFile({mediaId}: {mediaId: string}) {
    const lease = compression.lease({mediaId})
    /* A pass-through output is the source itself (or a copy of it). */
    if (lease && !lease.video.bytes && !lease.video.passthroughReason) {
      return lease
    }
    lease?.release()
    return undefined
  }

  function forget({
    mediaId,
    abandoned,
  }: {
    mediaId: string
    abandoned?: VideoAbandonReason
  }) {
    cancel({mediaId, abandoned})
    cancelCaptions({mediaId, keep: []})
    compression.retire({mediaId})
    videoTelemetries.delete(mediaId)
  }

  function reportPublished({plan}: {plan: ThreadPlan}) {
    for (const post of plan.posts) {
      const blob = embeddedVideoBlob({embed: post.record.embed})
      const telemetry = blob && publishableVideos.get(blob)
      if (!blob || !telemetry) continue
      publishableVideos.delete(blob)
      telemetry.published()
    }
  }

  function reportPublishUncertain({
    plan,
    cause,
  }: {
    plan: ThreadPlan
    cause: unknown
  }) {
    const uploadIds: string[] = []
    for (const post of plan.posts) {
      const blob = embeddedVideoBlob({embed: post.record.embed})
      const telemetry = blob && publishableVideos.get(blob)
      if (telemetry) uploadIds.push(telemetry.uploadId)
    }
    metric('composer:publish:uncertain', {
      postCount: plan.posts.length,
      videoUploadIds: uploadIds,
      errorClass: errorClass(cause),
    })
  }

  function destroy({abandoned}: {abandoned?: VideoAbandonReason} = {}) {
    if (destroyed) return
    destroyed = true
    const running = [...tasks.values()]
    tasks.clear()
    for (const task of running) task.cancel({abandoned})
    const captions = [...captionTasks.values()]
    captionTasks.clear()
    for (const entry of captions) entry.task.cancel()
    compression.clear()
    videoTelemetries.clear()
  }

  return {
    start,
    cancel,
    startCaption,
    cancelCaptions,
    forget,
    reportPublished,
    reportPublishUncertain,
    leaseCompressedVideoFile,
    destroy,
  }
}
