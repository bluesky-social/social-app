import {i18n} from '@lingui/core'

import {uploadBlob} from '#/lib/api/upload-blob'
import {AbortError} from '#/lib/async/cancelable'
import {
  compressImage,
  MAX_CONCURRENT_COMPRESSIONS,
} from '#/lib/media/image/compress'
import {getImageDim} from '#/lib/media/manip'
import {getUriSize} from '#/lib/media/uriSize'
import {compressVideo} from '#/lib/media/video/compress'
import {createVideoTelemetry} from '#/lib/media/video/telemetry'
import {uploadVideo as uploadVideoShared} from '#/lib/media/video/upload'
import {createTokenlessVideoServiceClient} from '#/lib/media/video/util'
import {getVideoMetadata} from '#/view/com/composer/videos/metadata'
import {copyVideoToCache} from '#/features/composer/store/uploads/copyVideoToCache'
import {createConcurrencyLimit} from '#/features/composer/store/uploads/createConcurrencyLimit'
import {createScalarVideoMetadata} from '#/features/composer/store/uploads/createScalarVideoMetadata'
import {
  releaseCompressedImage,
  releaseCompressedVideo,
  releaseVideoProbeUri,
} from '#/features/composer/store/uploads/mediaRelease'
import {
  type CaptionUploadDependencies,
  type ImageUploadDependencies,
  type VideoUploadDependencies,
} from '#/features/composer/store/uploads/workers'

/*
 * One module-level limiter, so the cap holds across posts, retries, and
 * overlapping stores, including a replaced store whose old compression is
 * still running. It matches the shared compressImage limit, which caps
 * compressions app-wide; this one also covers the dimension read and drops
 * queued work when an attempt is cancelled, which the shared limit cannot.
 */
const limitImageCompression = createConcurrencyLimit({
  max: MAX_CONCURRENT_COMPRESSIONS,
})

/*
 * One video compression at a time, across posts and stores. Each one holds
 * a hardware encoder and large buffers, and several at once is the same
 * memory risk that capped image compression (APP-3190). Videos wait in
 * order; the existing composer has no such cap.
 *
 * The compressor rejects the moment it is cancelled, while the native encoder
 * is still winding down (APP-4457). Holding the slot briefly after a cancel
 * keeps the next video from starting a second encoder alongside it; a hung
 * encoder (APP-4453) still frees the slot once the grace ends.
 */
const limitVideoCompression = createConcurrencyLimit({
  max: 1,
  abortGraceMs: 2000,
})

/*
 * Production implementations the upload service hands the upload workers.
 * Tests never swap these here; they fake a worker's dependencies by calling
 * it directly or through `__uploadWorkers`.
 */
export const imageUploadDependencies: ImageUploadDependencies = {
  getImageDimensions: getImageDim,
  compressImage,
  uploadBlob,
  releaseCompressedImage,
  limitImageCompression,
}

export const videoUploadDependencies: VideoUploadDependencies = {
  /* The shared helper's returned URI is a new object URL on web; see the adapter. */
  getVideoMetadata: createScalarVideoMetadata({
    getVideoMetadata,
    releaseProbeUri: releaseVideoProbeUri,
  }),
  getImageDimensions: getImageDim,
  getFileSize: getUriSize,
  copyVideoToCache,
  createVideoTelemetry,
  compressVideo,
  limitVideoCompression,
  uploadVideo: args => uploadVideoShared({...args, i18n}),
  releaseCompressedVideo,
  createVideoServiceClient: createTokenlessVideoServiceClient,
  sleep: abortableSleep,
}

export const captionUploadDependencies: CaptionUploadDependencies = {
  uploadBlob,
}

/**
 * Sleeps for `ms`, rejecting with `AbortError` if `signal` aborts first.
 * Exported for its test.
 */
export function abortableSleep({
  ms,
  signal,
}: {
  ms: number
  signal: AbortSignal
}) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new AbortError())
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(new AbortError())
    }
    /* Polling reuses one signal, so detach on resolve to avoid piling up listeners. */
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, {once: true})
  })
}
