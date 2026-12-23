import {type VideoThumbnail} from 'expo-video'

export function generateVideoThumbnail(
  _uri: string,
  _options: {maxSize?: number} = {},
): Promise<VideoThumbnail> {
  return Promise.reject(new Error('Video thumbnails are not supported on web'))
}
