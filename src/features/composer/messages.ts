import {type I18n} from '@lingui/core'
import {msg} from '@lingui/core/macro'

import {VIDEO_MAX_SIZE_MB} from '#/lib/constants'
import {type LinkResolutionErrorCode} from '#/features/composer/store/linkResolver'
import {type UploadErrorCode} from '#/features/composer/store/types'

/*
 * Localized copy for the failure codes composer state holds. State stores
 * codes only; callers turn them into text at the edge, inside or outside
 * React (`useLingui().i18n` in a component). These are plain functions over
 * `msg` descriptors because Lingui's `t` macro is only compiled where the
 * `useLingui()` binding is lexically in scope. Passing the alias into another
 * function leaves the tagged templates uncompiled and they render empty.
 *
 * Planner error codes have no copy here; each surface owns that (the
 * tester's is `planErrorHint` in `DebugComposer/copy.ts`).
 */

/**
 * User-facing copy for a failed upload. `detail` and `failureCode` are the
 * video service's own text and code, if any, mapped to copy like the existing
 * composer does.
 */
export function getUploadFailureMessage({
  failure,
  i18n,
}: {
  failure: {code: UploadErrorCode; detail?: string; failureCode?: string}
  i18n: I18n
}): string {
  switch (failure.code) {
    case 'invalid-image-dimensions':
      return i18n._(msg`The selected image has invalid dimensions.`)
    case 'unreadable-media':
      return i18n._(msg`The selected file could not be read.`)
    case 'unsupported-video-format':
      return i18n._(msg`The selected video uses an unsupported format.`)
    case 'invalid-video-dimensions':
      return i18n._(msg`The selected video has invalid dimensions.`)
    case 'video-too-long':
      return i18n._(msg`The selected video is too long.`)
    case 'video-too-large':
      return i18n._(
        msg`The selected video is larger than ${VIDEO_MAX_SIZE_MB} MB. Please try again with a smaller file.`,
      )
    case 'video-upload-limit':
      return (
        getVideoServiceMessage({message: failure.detail, i18n}) ??
        (failure.detail ||
          i18n._(
            msg`You have temporarily reached the limit for video uploads. Please try again later.`,
          ))
      )
    case 'video-rejected':
      return (
        getVideoValidationMessage({error: failure.detail, i18n}) ??
        i18n._(msg`The selected video could not be processed.`)
      )
    case 'video-processing-failed':
      return getVideoProcessingMessage({
        failureCode: failure.failureCode,
        error: failure.detail,
        i18n,
      })
    case 'video-failed':
      return (
        getVideoServiceMessage({message: failure.detail, i18n}) ??
        i18n._(msg`The video could not be processed or uploaded.`)
      )
    case 'network':
      return i18n._(
        msg`An upload failed. Please check your internet connection and try again.`,
      )
    case 'image-failed':
      return i18n._(msg`The image could not be processed or uploaded.`)
    case 'caption-failed':
      return i18n._(msg`A video caption could not be uploaded.`)
    default:
      return failure.code satisfies never
  }
}

/*
 * The video service's (Lumi's) own messages for a refused upload, with the
 * existing composer's copy so they reuse its translations.
 * https://github.com/bluesky-social/tango/blob/lumi/lumi/worker/permissions.go#L77
 */
function getVideoServiceMessage({
  message,
  i18n,
}: {
  message: string | undefined
  i18n: I18n
}): string | undefined {
  switch (message) {
    case 'User is not allowed to upload videos':
      return i18n._(msg`You are not allowed to upload videos.`)
    case 'Uploading is disabled at the moment':
      return i18n._(
        msg`Hold up! We’re gradually giving access to video, and you’re still waiting in line. Check back soon!`,
      )
    case "Failed to get user's upload stats":
      return i18n._(
        msg`We were unable to determine if you are allowed to upload videos. Please try again.`,
      )
    case 'User has exceeded daily upload bytes limit':
      return i18n._(
        msg`You've reached your daily limit for video uploads (too many bytes)`,
      )
    case 'User has exceeded daily upload videos limit':
      return i18n._(
        msg`You've reached your daily limit for video uploads (too many videos)`,
      )
    case 'Account is not old enough to upload videos':
      return i18n._(
        msg`Your account is not yet old enough to upload videos. Please try again later.`,
      )
    case 'file size (100000001 bytes) is larger than the maximum allowed size (100000000 bytes)':
    case 'file size (300000001 bytes) is larger than the maximum allowed size (300000000 bytes)':
      return i18n._(
        msg`The selected video is larger than ${VIDEO_MAX_SIZE_MB} MB. Please try again with a smaller file.`,
      )
    case 'Confirm your email address to upload videos':
      return i18n._(msg`Please confirm your email address to upload videos.`)
  }
}

/** The video service's validation errors for a rejected job. */
function getVideoValidationMessage({
  error,
  i18n,
}: {
  error: string | undefined
  i18n: I18n
}): string | undefined {
  switch (error) {
    case 'video_too_long':
      return i18n._(msg`The selected video is too long.`)
    case 'bad_aspect_ratio':
      return i18n._(msg`The selected video has an unsupported aspect ratio.`)
    case 'unsupported_codec':
      return i18n._(msg`The selected video uses an unsupported format.`)
    case 'encoded_video_too_large':
      return i18n._(
        msg`The processed video is too large. Please try again with a smaller file.`,
      )
  }
}

/** A failed processing job, by the video service's failure code. */
function getVideoProcessingMessage({
  failureCode,
  error,
  i18n,
}: {
  failureCode: string | undefined
  error: string | undefined
  i18n: I18n
}): string {
  /* Workers deployed before failure codes report validation errors only. */
  if (!failureCode) {
    const validation = getVideoValidationMessage({error, i18n})
    if (validation) return validation
  }
  switch (failureCode) {
    case 'encoding_failure':
      return i18n._(msg`The selected video could not be encoded.`)
    case 'pds_upload_failure':
      return i18n._(
        msg`The video could not be uploaded to your hosting provider. Please try again.`,
      )
    case 'pds_upload_unsupported_blob_size':
      return i18n._(
        msg`Your hosting provider does not support videos this large. Please try again with a smaller file.`,
      )
    default:
      return i18n._(msg`Video failed to process`)
  }
}

/** User-facing copy for a link that failed to resolve. */
export function getLinkFailureMessage({
  code,
  i18n,
}: {
  code: LinkResolutionErrorCode
  i18n: I18n
}): string {
  switch (code) {
    case 'embedding-disabled':
      /* Same copy as the legacy composer, so it reuses its translations. */
      return i18n._(msg`This post's author has disabled quote posts.`)
    case 'quote-author-blocked':
      /* Same copy as the legacy composer, so it reuses its translations. */
      return i18n._(msg`Cannot interact with a blocked user`)
    case 'post-not-found':
      /* Shared with the thread screen, so it reuses its translations. */
      return i18n._(msg`Post not found`)
    case 'unknown':
      return i18n._(msg`The link could not be resolved. Please try again.`)
    default:
      return code satisfies never
  }
}
