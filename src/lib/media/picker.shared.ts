import {
  type ImagePickerOptions,
  type ImagePickerResult,
  launchImageLibraryAsync,
  UIImagePickerPreferredAssetRepresentationMode,
  VideoExportPreset,
} from 'expo-image-picker'
import {t} from '@lingui/core/macro'

import {logger} from '#/logger'
import {type ImageMeta} from '#/state/gallery'
import * as Toast from '#/components/Toast'
import {IS_IOS} from '#/env'
import {VIDEO_MAX_DURATION_MS} from '../constants'
import {redactError} from './redactError'
import {getDataUriSize} from './util'

export type PickerImage = ImageMeta & {
  size: number
}

/**
 * Wraps `launchImageLibraryAsync` so a native failure doesn't fail silently.
 * The picker resolves (not rejects) when the user cancels, so any rejection is
 * a real failure, e.g. a corrupt image or a cache directory the app can't
 * write to. Callers already treat a canceled result as a no-op, so we report
 * the failure to the user and resolve as canceled.
 */
export async function safeLaunchImageLibrary(
  options: ImagePickerOptions,
): Promise<ImagePickerResult> {
  try {
    return await launchImageLibraryAsync(options)
  } catch (e) {
    const code =
      e instanceof Error && 'code' in e && typeof e.code === 'string'
        ? e.code
        : undefined
    const error = redactError(e)
    /*
     * Some iOS picker exceptions have an empty description (e.g.
     * FailedCreatingUIImage), and the JS error has no stack frames, so Sentry
     * would show a bare "Error". Fall back to the code so they stay
     * identifiable and group by cause.
     */
    if (code && error instanceof Error && !error.message) {
      error.message = code
    }
    logger.error(error, {message: 'Failed to load media from picker', code})
    Toast.show(
      t`Couldn’t load the selected file. Try again or choose a different one.`,
      {type: 'error'},
    )
    return {canceled: true, assets: null}
  }
}

export async function openPicker(opts?: ImagePickerOptions) {
  const response = await safeLaunchImageLibrary({
    exif: false,
    mediaTypes: ['images'],
    quality: 1,
    selectionLimit: 1,
    ...opts,
    shouldDownloadFromNetwork: true,
    legacy: true,
    preferredAssetRepresentationMode:
      UIImagePickerPreferredAssetRepresentationMode.Automatic,
  })

  return (response.assets ?? [])
    .filter(asset => {
      if (asset.mimeType?.startsWith('image/')) return true
      Toast.show(t`Only image files are supported`, {
        type: 'warning',
      })
      return false
    })
    .map(image => ({
      mime: image.mimeType || 'image/jpeg',
      height: image.height,
      width: image.width,
      path: image.uri,
      size: getDataUriSize(image.uri),
    }))
}

export async function openUnifiedPicker({
  selectionCountRemaining,
  videoMaxDurationMs = VIDEO_MAX_DURATION_MS,
}: {
  selectionCountRemaining: number
  videoMaxDurationMs?: number
}) {
  return await safeLaunchImageLibrary({
    // Returns the file's metadata to JS so a description written into it can
    // become the initial alt text. The file itself is unchanged.
    exif: true,
    mediaTypes: ['images', 'videos'],
    quality: 1,
    allowsMultipleSelection: true,
    legacy: true,
    // Reading videos as base64 can fail in the browser before callers have a
    // chance to validate the file size. Web callers can read image files from
    // the `file` returned on each asset after validation instead.
    base64: false,
    selectionLimit: IS_IOS ? selectionCountRemaining : undefined,
    shouldDownloadFromNetwork: true,
    preferredAssetRepresentationMode:
      UIImagePickerPreferredAssetRepresentationMode.Automatic,
    videoExportPreset: VideoExportPreset.Passthrough,
    videoMaxDuration: videoMaxDurationMs / 1000,
  })
}
