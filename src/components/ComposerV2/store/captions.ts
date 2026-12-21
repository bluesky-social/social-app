import {type BlobRef} from '@atproto/lex'

import {
  type CaptionUpload,
  type PostMediaVideo,
  type VideoCaption,
} from '#/components/ComposerV2/store/types'

/** Whether an upload was made from exactly this caption's language and text. */
export function isCaptionUploadFor({
  upload,
  caption,
}: {
  upload: VideoCaption
  caption: VideoCaption
}): boolean {
  return upload.lang === caption.lang && upload.content === caption.content
}

/** The upload of this caption's exact current contents, if one exists. */
export function findCaptionUpload({
  item,
  caption,
}: {
  item: Pick<PostMediaVideo, 'captionUploads'>
  caption: VideoCaption
}): CaptionUpload | undefined {
  return item.captionUploads.find(upload =>
    isCaptionUploadFor({upload, caption}),
  )
}

/**
 * Whether a video's current captions can be published, derived from state
 * alone. A failure wins over a caption that is still uploading, so callers
 * surface what needs a retry. The video file's own upload is separate.
 */
export function getCaptionsReadiness({
  item,
}: {
  item: Pick<PostMediaVideo, 'captions' | 'captionUploads'>
}):
  | {state: 'ready'; captions: Array<{lang: string; file: BlobRef}>}
  | {state: 'failed'}
  | {state: 'not-ready'} {
  const uploads = item.captions.map(caption =>
    findCaptionUpload({item, caption}),
  )
  if (uploads.some(upload => upload?.state === 'failed')) {
    return {state: 'failed'}
  }
  const captions: Array<{lang: string; file: BlobRef}> = []
  for (const upload of uploads) {
    if (upload?.state !== 'uploaded') return {state: 'not-ready'}
    captions.push({lang: upload.lang, file: upload.blob})
  }
  return {state: 'ready', captions}
}

/** Whether `retryMediaUpload` would restart any of this video's captions. */
export function hasRetryableCaptionFailure({
  item,
}: {
  item: Pick<PostMediaVideo, 'captionUploads'>
}): boolean {
  return item.captionUploads.some(
    upload => upload.state === 'failed' && upload.retryable,
  )
}

export type CaptionLanguageErrorCode =
  'missing-caption-language' | 'duplicate-caption-language'

/**
 * Captions publish one blob per language, so a blank or repeated language can
 * never be planned correctly. Languages are compared trimmed and exact.
 */
export function validateCaptionLanguages({
  captions,
}: {
  captions: ReadonlyArray<{lang: string}>
}): CaptionLanguageErrorCode | undefined {
  const seen = new Set<string>()
  for (const {lang} of captions) {
    const trimmed = lang.trim()
    if (!trimmed) return 'missing-caption-language'
    if (seen.has(trimmed)) return 'duplicate-caption-language'
    seen.add(trimmed)
  }
  return undefined
}
