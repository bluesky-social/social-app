import {
  createVideoPlayer,
  type VideoPlayer,
  type VideoThumbnail,
} from 'expo-video'

const LOAD_TIMEOUT_MS = 10_000

/**
 * Grabs the first frame of a local video as a native image, which expo-image
 * takes directly as a `source`. Nothing is written to disk.
 */
export async function generateVideoThumbnail(
  uri: string,
  {maxSize}: {maxSize?: number} = {},
): Promise<VideoThumbnail> {
  const player = createVideoPlayer(uri)
  try {
    await waitUntilReady(player)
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
