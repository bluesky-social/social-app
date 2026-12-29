import {
  type ImagePickerOptions,
  type ImagePickerResult,
} from 'expo-image-picker'
import {type OpenCropperOptions} from '@bsky.app/expo-image-crop-tool'

import {
  openUnifiedPicker as openExpoPicker,
  type PickerImage,
} from './picker.shared'
import {readVideoMetadata} from './video/readVideoMetadata'

export {openPicker} from './picker.shared'

export async function openUnifiedPicker(
  options: Parameters<typeof openExpoPicker>[0],
): Promise<ImagePickerResult> {
  const result = await openExpoPicker(options)
  if (result.canceled) return result

  const assets = await Promise.all(
    result.assets.map(async asset => {
      const duration = asset.duration ?? 0
      if (
        asset.type !== 'video' ||
        !asset.file ||
        (Number.isFinite(duration) && duration > 0)
      ) {
        return asset
      }

      /*
       * Expo reports zero when the browser cannot play the file. The upload
       * service can still handle it if the container has valid metadata.
       */
      try {
        return {...asset, ...(await readVideoMetadata(asset.file))}
      } catch {
        return asset
      }
    }),
  )
  return {...result, assets}
}

export async function openCamera(
  _opts: ImagePickerOptions,
): Promise<PickerImage> {
  throw new Error('openCamera is not supported on web')
}

export async function openCropper(
  _opts: OpenCropperOptions,
): Promise<PickerImage> {
  throw new Error(
    'openCropper is not supported on web. Use EditImageDialog instead.',
  )
}
