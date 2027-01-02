import {type ImagePickerAsset} from 'expo-image-picker'
import {
  type AudioCodec,
  type Input as MediaBunnyInput,
  type OutputFormat,
  type VideoCodec,
} from 'mediabunny'

import {AbortError} from '#/lib/async/cancelable'
import {VIDEO_MAX_SIZE} from '#/lib/constants'
import {VideoTooLargeError} from '#/lib/media/video/errors'
import {logger} from '#/logger'
import {hasWebCodecs} from '#/view/com/composer/videos/metadata'
import {
  COMPRESSION_MAX_DIMENSION,
  COMPRESSION_MIN_SIZE_BYTES,
  COMPRESSION_TARGET_BITRATE,
} from './constants'
import {loadMediaBunny} from './mediabunny'
import {type CompressedVideo, type ProbedMetadata} from './types'

export async function compressVideo(
  asset: ImagePickerAsset,
  opts?: {
    signal?: AbortSignal
    onProgress?: (progress: number) => void
    onProbe?: (metadata: ProbedMetadata) => void
  },
): Promise<CompressedVideo> {
  const {onProgress, signal, onProbe} = opts || {}
  throwIfAborted(signal)

  logger.debug('compress: starting', {
    uri: asset.uri.slice(0, 50),
    hasWebCodecs: hasWebCodecs(),
  })

  /*
   * Prefer the original File over re-fetching the blob URL. A fetch round
   * trip copies the bytes and fails with a bare TypeError if the URL was
   * revoked or the read fails - the top web compressFailed error class.
   */
  const blob = asset.file ?? (await (await fetch(asset.uri)).blob())

  const isGif = blob.type === 'image/gif'
  const hasCodecs = hasWebCodecs()

  // Probe pass: extract source metadata via mediabunny before any compression
  // decision. Fires before doCompression so the probed event lands ahead of
  // compressCompleted/compressSkipped in the funnel. GIFs and missing
  // WebCodecs both skip this compression probe.
  if (onProbe && !isGif && hasCodecs) {
    try {
      onProbe(await probeWithMediaBunny(blob))
    } catch (e) {
      logger.debug('video probe failed', {safeMessage: e})
    }
  }

  logger.debug('compress: fetched blob', {
    size: blob.size,
    mimeType: blob.type,
    isGif,
    minSizeForCompression: COMPRESSION_MIN_SIZE_BYTES,
  })

  // Try MediaBunny compression if WebCodecs is available and file is large enough
  // Skip GIFs - MediaBunny doesn't support them
  let fallbackReason: NonNullable<CompressedVideo['passthroughReason']> | null =
    null
  if (isGif) {
    fallbackReason = 'gif'
  } else if (!hasCodecs) {
    fallbackReason = 'no-webcodecs'
  } else if (blob.size < COMPRESSION_MIN_SIZE_BYTES) {
    fallbackReason = 'below-byte-threshold'
  } else {
    try {
      return await doCompression(blob, asset.uri, {onProgress, signal})
    } catch (e) {
      throwIfAborted(signal)
      logger.warn('compress: MediaBunny compression failed, using original', {
        safeMessage: e,
      })
      fallbackReason = 'compress-error-fallback'
    }
  }

  logger.debug('compress: skipping compression', {
    hasWebCodecs: hasCodecs,
    blobSize: blob.size,
    minSize: COMPRESSION_MIN_SIZE_BYTES,
    reason: fallbackReason,
  })

  // No compression path - just return the blob as-is
  throwIfAborted(signal)
  if (blob.size > VIDEO_MAX_SIZE) {
    throw new VideoTooLargeError()
  }

  const bytes = await blob.arrayBuffer()
  throwIfAborted(signal)
  return {
    uri: asset.uri,
    size: blob.size,
    bytes,
    mimeType: blob.type || 'video/mp4',
    passthroughReason: fallbackReason,
  }
}

async function probeWithMediaBunny(blob: Blob): Promise<ProbedMetadata> {
  const {INPUT_FORMATS, BlobSource, Input} = await loadMediaBunny()
  const input = new Input({
    source: new BlobSource(blob),
    formats: INPUT_FORMATS,
  })
  try {
    const videoTrack = await input.getPrimaryVideoTrack()
    if (!videoTrack) {
      throw new Error('No video track found')
    }
    const audioTrack = await input.getPrimaryAudioTrack()
    const [codec, codedWidth, codedHeight, rotation, isHDR, stats, duration] =
      await Promise.all([
        videoTrack.getCodec(),
        videoTrack.getCodedWidth(),
        videoTrack.getCodedHeight(),
        videoTrack.getRotation(),
        videoTrack.hasHighDynamicRange(),
        // Sample a small fixed slice instead of scanning the whole file - we
        // only want an approximate bitrate / frame rate for telemetry.
        videoTrack.computePacketStats(100),
        input.computeDuration(),
      ])
    return {
      mimeType: blob.type || 'video/mp4',
      codec: codec ?? 'unknown',
      width: codedWidth,
      height: codedHeight,
      duration,
      bitrate: Math.round(stats.averageBitrate),
      fileSize: blob.size,
      hasAudio: audioTrack !== null,
      frameRate: stats.averagePacketRate,
      rotation,
      isHDR,
    }
  } finally {
    input.dispose()
  }
}

async function findEncodableVideoCodec(
  width: number,
  height: number,
  codecs: VideoCodec[],
): Promise<VideoCodec | undefined> {
  const {canEncodeVideo} = await loadMediaBunny()
  for (const codec of codecs) {
    const canEncode = await canEncodeVideo(codec, {
      width,
      height,
      bitrate: COMPRESSION_TARGET_BITRATE,
    })
    logger.debug('compress: checking video codec', {
      codec,
      canEncode,
      width,
      height,
    })
    if (canEncode) return codec
  }
}

async function* prepareConversions(
  input: MediaBunnyInput,
  signal?: AbortSignal,
) {
  const {BufferTarget, Conversion, Mp4OutputFormat, Output, WebMOutputFormat} =
    await loadMediaBunny()
  const [videoTrack, audioTrack] = await Promise.all([
    input.getPrimaryVideoTrack(),
    input.getPrimaryAudioTrack(),
  ])
  if (!videoTrack) throw new Error('No video track found')

  const {width, height} = calculateDimensions(
    videoTrack.displayWidth,
    videoTrack.displayHeight,
    COMPRESSION_MAX_DIMENSION,
  )
  const formats: {
    format: OutputFormat
    videoCodecs: VideoCodec[]
    audioCodecs: AudioCodec[]
  }[] = [
    {
      format: new Mp4OutputFormat(),
      videoCodecs: ['avc', 'hevc'],
      audioCodecs: ['aac', 'opus'],
    },
    {
      format: new WebMOutputFormat(),
      videoCodecs: ['vp9', 'vp8'],
      audioCodecs: ['opus', 'vorbis'],
    },
  ]
  const sourceAudioCodec = await audioTrack?.getCodec()

  for (const {format, videoCodecs, audioCodecs} of formats) {
    throwIfAborted(signal)
    const videoCodec = await findEncodableVideoCodec(width, height, videoCodecs)
    if (!videoCodec) continue

    // A matching codec lets MediaBunny copy audio without re-encoding it.
    const preferredAudioCodecs =
      sourceAudioCodec && audioCodecs.includes(sourceAudioCodec)
        ? [
            sourceAudioCodec,
            ...audioCodecs.filter(codec => codec !== sourceAudioCodec),
          ]
        : audioCodecs

    for (const audioCodec of audioTrack ? preferredAudioCodecs : [undefined]) {
      throwIfAborted(signal)
      const target = new BufferTarget()
      const conversion = await Conversion.init({
        input,
        output: new Output({format, target}),
        showWarnings: false,
        video: {
          codec: videoCodec,
          bitrate: COMPRESSION_TARGET_BITRATE,
          width,
          height,
          fit: 'contain',
        },
        audio: audioCodec ? {codec: audioCodec} : undefined,
      })

      // An otherwise valid conversion can silently discard the source audio.
      if (
        conversion.isValid &&
        !conversion.discardedTracks.some(
          ({track}) =>
            track.id === videoTrack.id || track.id === audioTrack?.id,
        )
      ) {
        yield {conversion, target, mimeType: format.mimeType}
      }
    }
  }
}

async function doCompression(
  blob: Blob,
  originalUri: string,
  opts: {
    onProgress?: (progress: number) => void
    signal?: AbortSignal
  },
): Promise<CompressedVideo> {
  const {onProgress, signal} = opts

  const {INPUT_FORMATS, BlobSource, Input} = await loadMediaBunny()
  const input = new Input({
    source: new BlobSource(blob),
    formats: INPUT_FORMATS,
  })

  try {
    let lastError: unknown = new Error(
      'No supported conversion preserves the video and audio',
    )
    let reportedProgress = 0
    const candidates = prepareConversions(input, signal)
    for await (const {conversion, target, mimeType} of candidates) {
      throwIfAborted(signal)
      if (onProgress) {
        conversion.onProgress = progress => {
          if (progress >= reportedProgress) {
            reportedProgress = progress
            onProgress(progress)
          }
        }
      }

      const onAbort = () => {
        void conversion.cancel().catch(() => {})
      }
      signal?.addEventListener('abort', onAbort, {once: true})
      try {
        await conversion.execute()
        throwIfAborted(signal)

        const bytes = target.buffer
        if (!bytes?.byteLength)
          throw new Error('Compression produced empty output')
        if (bytes.byteLength > VIDEO_MAX_SIZE) throw new VideoTooLargeError()

        return {uri: originalUri, size: bytes.byteLength, bytes, mimeType}
      } catch (error) {
        throwIfAborted(signal)
        // An encoder may fail during setup after passing the capability check.
        lastError = error
      } finally {
        signal?.removeEventListener('abort', onAbort)
      }
    }
    throw lastError
  } finally {
    input.dispose()
  }
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new AbortError()
}

function calculateDimensions(
  width: number,
  height: number,
  maxDimension: number,
): {width: number; height: number} {
  const maxSide = Math.max(width, height)
  if (maxSide <= maxDimension) {
    return {width, height}
  }

  const scale = maxDimension / maxSide
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  }
}
