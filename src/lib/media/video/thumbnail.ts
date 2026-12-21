import {
  createVideoPlayer,
  type VideoPlayer,
  type VideoThumbnail,
} from 'expo-video'

import {IS_ANDROID} from '#/env'

const LOAD_TIMEOUT_MS = 10_000

/**
 * Grabs the first frame of a local video as a native image, which expo-image
 * takes directly as a `source`. Nothing is written to disk.
 */
export async function generateVideoThumbnail(
  uri: string,
  {maxSize}: {maxSize?: number} = {},
): Promise<VideoThumbnail> {
  const player = createVideoPlayer(IS_ANDROID ? toAndroidFileUri(uri) : uri)
  try {
    // Android reads the frame straight from the source, not the loaded player
    if (!IS_ANDROID) {
      await waitUntilReady(player)
    }
    const [thumbnail] = await player.generateThumbnailsAsync(
      0,
      maxSize ? {maxWidth: maxSize, maxHeight: maxSize} : undefined,
    )
    if (!thumbnail) {
      throw new Error('No video thumbnail generated')
    }
    return thumbnail
  } finally {
    player.release()
  }
}

/*
 * The player sets its item asynchronously (on iOS via the main queue, even
 * after `replaceAsync` resolves), and iOS returns no thumbnails until it has
 * one.
 */
function waitUntilReady(player: VideoPlayer) {
  return new Promise<void>((resolve, reject) => {
    if (player.status === 'readyToPlay') {
      resolve()
      return
    }
    const timeout = setTimeout(() => {
      subscription.remove()
      reject(new Error('Timed out loading video for thumbnail'))
    }, LOAD_TIMEOUT_MS)
    const subscription = player.addListener(
      'statusChange',
      ({status, error}) => {
        if (status === 'readyToPlay') {
          clearTimeout(timeout)
          subscription.remove()
          resolve()
        } else if (status === 'error') {
          clearTimeout(timeout)
          subscription.remove()
          reject(new Error(error?.message ?? 'Failed to load video'))
        }
      },
    )
  })
}

/*
 * expo-video on Android passes a file URI to MediaMetadataRetriever with only
 * `file://` stripped, so percent-escapes stay in the path. Draft media file
 * names are URI-encoded, so their URIs are full of them.
 */
function toAndroidFileUri(uri: string) {
  if (!uri.startsWith('file://')) return uri
  return 'file://' + decodeURIComponent(uri.slice('file://'.length))
}
