import {UploadLimitError, VideoTooLargeError} from '#/lib/media/video/errors'
import {isNetworkError, shouldRetryError} from '#/lib/strings/errors'
import {type ComposerErrorKind} from '#/features/composer/errorReporting'
import {type UploadErrorCode} from '#/features/composer/store/types'

/**
 * A source that can never upload as picked: a bad dimension, an unsupported
 * format, or bytes that cannot be read. Non-retryable, unlike a transient
 * compression or network failure.
 */
export class MediaValidationError extends Error {
  constructor(
    public code: Extract<
      UploadErrorCode,
      | 'invalid-image-dimensions'
      | 'unsupported-video-format'
      | 'invalid-video-dimensions'
      | 'video-too-long'
      | 'unreadable-media'
    >,
  ) {
    super(code)
    this.name = 'MediaValidationError'
  }
}

/**
 * A remote media source answered with a transient HTTP error (408, 429, or
 * 5xx). Retrying may succeed, so it is a network failure, not a bug.
 */
export class RemoteSourceUnavailableError extends Error {
  constructor(public status: number) {
    super(`Remote media source is unavailable (HTTP ${status})`)
    this.name = 'RemoteSourceUnavailableError'
  }
}

/** The video service reported a failed or unusable job. */
export class VideoJobError extends Error {
  constructor(
    public message: string,
    public failureCode?: string,
  ) {
    super(message)
    this.name = 'VideoJobError'
  }
}

/** The one classification of an upload failure: state, diagnostic, and copy all derive from it. */
export type UploadFailureClassification = {
  code: UploadErrorCode
  retryable: boolean
  kind: ComposerErrorKind
  /** Server-supplied text the UI may show instead of its own copy. */
  detail?: string
}

/**
 * Classifies a worker error once. Order matters: input validation, then the
 * shared limit errors, then a rejected video job, then transport failures,
 * then what is specific to the kind of media.
 */
export function classifyUploadError({
  error,
  mediaKind,
}: {
  error: unknown
  mediaKind: 'image' | 'video' | 'caption'
}): UploadFailureClassification {
  if (error instanceof MediaValidationError) {
    return {code: error.code, retryable: false, kind: 'validation'}
  }
  if (error instanceof RemoteSourceUnavailableError) {
    return {code: 'network', retryable: true, kind: 'operational'}
  }
  if (error instanceof VideoTooLargeError) {
    return {code: 'video-too-large', retryable: false, kind: 'validation'}
  }
  if (error instanceof UploadLimitError) {
    return {
      code: 'video-upload-limit',
      /*
       * The limit is temporary, so a retry is allowed right away and reuses
       * the retained compression; any cooldown is the UI's call.
       */
      retryable: true,
      kind: 'operational',
      detail: error.message,
    }
  }
  /*
   * A rejected job is never retryable, even when the server's message happens
   * to look like a network error.
   */
  if (
    error instanceof VideoJobError &&
    error.failureCode === 'validation_failure'
  ) {
    return {code: 'video-rejected', retryable: false, kind: 'operational'}
  }
  if (isNetworkError(error) || shouldRetryError(error)) {
    return {code: 'network', retryable: true, kind: 'operational'}
  }
  if (mediaKind === 'image') {
    return {code: 'image-failed', retryable: true, kind: 'unexpected'}
  }
  if (mediaKind === 'caption') {
    return {code: 'caption-failed', retryable: true, kind: 'unexpected'}
  }
  if (error instanceof VideoJobError) {
    return {
      code: 'video-processing-failed',
      retryable: true,
      kind: 'operational',
    }
  }
  return {code: 'video-failed', retryable: true, kind: 'unexpected'}
}
