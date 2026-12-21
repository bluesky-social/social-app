import {createVideoPlayer, type VideoThumbnail} from 'expo-video'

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
