import {type ImagePickerAsset} from 'expo-image-picker'

import {extractDataUriMime} from '#/lib/media/util'
import {extToMime} from '#/lib/media/video/util'
import {IS_WEB} from '#/env'
import {validDimensions} from '#/features/composer/store/media'
import {
  type PostMediaImage,
  type PostMediaVideo,
  type ResolvedSourceMetadata,
} from '#/features/composer/store/types'
import {
  MediaValidationError,
  RemoteSourceUnavailableError,
} from '#/features/composer/store/uploads/errors'

/*
 * Media source preparation for the upload workers. Known item metadata is used
 * first, then cheap sources (a web File's type and size, a data URI's MIME
 * type, a file extension, a native file stat), and a metadata helper runs only
 * for values that are still missing. Each result includes the prepared
 * metadata so the store can retain it for retries of the same item.
 */

type GetImageDimensions = (
  uri: string,
) => Promise<{width: number; height: number}>

/**
 * What the worker reads from a video metadata probe. Deliberately omits the
 * probed asset's `uri` and `file`: the production adapter owns and releases
 * any URL the shared helper created (see `createScalarVideoMetadata`).
 */
export type ProbedVideoMetadata = {
  width: number
  height: number
  mimeType?: string | null
  /** Milliseconds. */
  duration?: number | null
  fileSize?: number
}

export type GetVideoMetadata = (
  file: File | string,
  fallbackMimeType?: string,
) => Promise<ProbedVideoMetadata>

/**
 * The web image loader rejects with an `Event` when the bytes cannot be
 * decoded. Native `Image.getSize` rejects when the file cannot be read, but
 * resolves 0x0 for undecodable bytes, which the dimension checks reject
 * instead. Either way a rejection means the source is unreadable, so retrying
 * would fail the same way.
 */
async function readDimensions({
  uri,
  getImageDimensions,
}: {
  uri: string
  getImageDimensions: GetImageDimensions
}) {
  try {
    return await getImageDimensions(uri)
  } catch {
    throw new MediaValidationError('unreadable-media')
  }
}

/** Resolve image dimensions and MIME type without re-reading known values. */
export async function prepareImageSource({
  media,
  getImageDimensions,
}: {
  media: PostMediaImage
  getImageDimensions: GetImageDimensions
}): Promise<{
  source: {uri: string; width: number; height: number; mimeType?: string}
  metadata: ResolvedSourceMetadata
}> {
  /* An empty MIME type is as good as missing, so the fallbacks still run. */
  const mimeType = media.mimeType || dataUriMimeType({uri: media.uri})
  let dimensions = validDimensions(media)
    ? {width: media.width, height: media.height}
    : undefined
  if (!dimensions)
    dimensions = await readDimensions({uri: media.uri, getImageDimensions})
  return {
    source: {uri: media.uri, ...dimensions, mimeType},
    metadata: {...dimensions, mimeType},
  }
}

/**
 * Build the asset the shared video compressor expects. GIFs never reach the
 * video metadata probe: on iOS it never settles for a file without a video
 * track. Their dimensions come from the image loader and, on native, their size
 * from a file stat, so the compressor's GIF pass-through gets a real size.
 */
export async function prepareVideoSource({
  media,
  getVideoMetadata,
  getImageDimensions,
  getFileSize,
}: {
  media: PostMediaVideo
  getVideoMetadata: GetVideoMetadata
  getImageDimensions: GetImageDimensions
  getFileSize: (uri: string) => Promise<number>
}): Promise<{asset: ImagePickerAsset; metadata: ResolvedSourceMetadata}> {
  let file = media.file
    ? toFile({blob: media.file, type: media.mimeType})
    : undefined
  let mimeType = knownVideoMimeType({media})
  let dimensions = validDimensions(media)
    ? {width: media.width, height: media.height}
    : undefined
  let duration = media.duration
  let fileSize = media.fileSize ?? file?.size

  const needsProbe = () =>
    mimeType !== 'image/gif' && (!mimeType || !dimensions || duration == null)

  /*
   * The web metadata helper and compressor read a File. Fetch one only when a
   * URI-only source is missing its type or needs probing; the compressor
   * would otherwise fetch the same URI itself.
   */
  if (IS_WEB && !file && (!mimeType || needsProbe())) {
    const blob = await fetchSourceBlob({uri: media.uri})
    file = toFile({blob, type: mimeType})
    mimeType ??= file.type || undefined
    fileSize ??= file.size
  }

  if (mimeType === 'image/gif') {
    dimensions ??= await readDimensions({uri: media.uri, getImageDimensions})
    if (!IS_WEB && fileSize == null) {
      /* Like a failed dimension read: a GIF that can't be stat'ed is gone. */
      fileSize = await getFileSize(media.uri).catch(() => {
        throw new MediaValidationError('unreadable-media')
      })
    }
  } else if (needsProbe()) {
    const probed = IS_WEB
      ? await getVideoMetadata(file!, mimeType)
      : await getVideoMetadata(media.uri, mimeType)
    mimeType ??= probed.mimeType ?? undefined
    if (!dimensions && validDimensions(probed)) {
      dimensions = {width: probed.width, height: probed.height}
    }
    duration ??= probed.duration ?? undefined
    fileSize ??= probed.fileSize
  } else if (!IS_WEB && fileSize == null) {
    /*
     * Lets the compressor pass small acceptable files through untouched. It is
     * only an optimization for video: without a size the compressor transcodes.
     */
    fileSize = await getFileSize(media.uri).catch(() => undefined)
  }

  return {
    asset: {
      uri: media.uri,
      file,
      mimeType,
      width: dimensions?.width ?? 0,
      height: dimensions?.height ?? 0,
      duration,
      fileSize,
    },
    metadata: {...dimensions, mimeType, duration, fileSize},
  }
}

/**
 * A `blob:` or `data:` URI is local to this page, so a failed read means the
 * link is dead (a revoked object URL throws a TypeError that would classify as
 * a retryable network error). Remote URIs can fail transiently, so they keep
 * the raw transport error. A non-OK response is never read as the video: a
 * transient status (408, 429, 5xx) is a retryable network failure, and any
 * other status means the source is gone.
 */
async function fetchSourceBlob({uri}: {uri: string}): Promise<Blob> {
  const isLocal = uri.startsWith('blob:') || uri.startsWith('data:')
  try {
    const response = await fetch(uri)
    if (!response.ok) {
      const {status} = response
      if (!isLocal && (status === 408 || status === 429 || status >= 500)) {
        throw new RemoteSourceUnavailableError(status)
      }
      throw new MediaValidationError('unreadable-media')
    }
    return await response.blob()
  } catch (error) {
    if (isLocal) throw new MediaValidationError('unreadable-media')
    throw error
  }
}

function dataUriMimeType({uri}: {uri: string}) {
  if (!uri.startsWith('data:')) return undefined
  return extractDataUriMime(uri) || undefined
}

/**
 * A video's MIME type when it is known without reading the source: its
 * declared type, its web File's type, a data URI's type, or the URI's file
 * extension. An `image/gif` result keeps an animated GIF off the video probe.
 */
export function knownVideoMimeType({
  media,
}: {
  media: Pick<PostMediaVideo, 'mimeType' | 'file' | 'uri'>
}): string | undefined {
  return (
    media.mimeType ||
    media.file?.type ||
    dataUriMimeType({uri: media.uri}) ||
    extensionMimeType({uri: media.uri})
  )
}

/** The video extensions the upload path already recognizes, including GIF. */
function extensionMimeType({uri}: {uri: string}) {
  if (uri.startsWith('data:') || uri.startsWith('blob:')) return undefined
  const extension = uri.match(/\.([^.?#/]+)(?:[?#]|$)/)?.[1]
  if (!extension) return undefined
  try {
    return extToMime(extension)
  } catch {
    return undefined
  }
}

/** The web metadata helper needs a File; wrapping a Blob does not copy bytes. */
function toFile({blob, type}: {blob: Blob; type?: string}): File {
  if (typeof File !== 'undefined' && blob instanceof File) return blob
  return new File([blob], 'video', {type: blob.type || type})
}
