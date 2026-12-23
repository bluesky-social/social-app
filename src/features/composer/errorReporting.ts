import {type ComposerAdapterErrorCode} from '#/features/composer/adapters'
import {type ThreadPlanErrorCode} from '#/features/composer/planner'
import {type LinkResolutionErrorCode} from '#/features/composer/store/linkResolver'
import {
  type AttachmentSlot,
  type UploadErrorCode,
} from '#/features/composer/store/types'

/** How a reported failure is classified: bad input, a failed operation, or a bug. */
export type ComposerErrorKind = 'validation' | 'operational' | 'unexpected'

/** What the caller can do next about a reported failure. */
export type ComposerErrorRecovery = 'retry' | 'edit' | 'reconcile' | 'none'

/** Structural context only: never include text, paths, records, or UI messages. */
export type ComposerErrorEvent = {
  kind: ComposerErrorKind
  recovery: ComposerErrorRecovery
  postId?: string
  mediaId?: string
} & (
  | {
      source: 'initialization'
      code: ComposerAdapterErrorCode | 'initial-state-failed'
    }
  | {source: 'upload'; code: UploadErrorCode | 'upload-start-failed'}
  | {
      source: 'link-resolution'
      code: LinkResolutionErrorCode
      slot: AttachmentSlot
    }
  | {source: 'planner'; code: ThreadPlanErrorCode}
  | {
      source: 'writer'
      code:
        | 'write-precondition-failed'
        | 'apply-writes-failed'
        | 'apply-writes-rejected'
        | 'recent-topics-save-failed'
      /** Local post identities in the dispatched plan; never full records. */
      postIds?: readonly string[]
    }
)

/**
 * Optional synchronous session policy, not a global toast or event bus.
 * Register it with createThreadStore (adapters take it before a store exists),
 * then pass store.reportError to operation callers. It is inert after
 * destruction; supersedable callers must also guard their own attempt token.
 *
 * Each accepted failure is reported once per attempt at one owning boundary:
 * not again when catching its rejection, and not on renders, progress, or
 * reads of an already failed snapshot. A retry that fails again is a new
 * report. Cancelled, stale, and destroyed work is not reported, except a
 * dispatched write whose outcome is uncertain. Ordinary planner
 * preflight/record validation stays in the returned result.
 *
 * The separate, untrusted cause is for deliberate caller handling only: do
 * not display, serialize, or log it by default. Results and source-local
 * failure state remain authoritative; a throwing callback never replaces an
 * outcome or interrupts cleanup.
 */
export type ComposerOnError = (
  event: ComposerErrorEvent,
  cause?: unknown,
) => void

/** Reporting is best-effort and must never replace an operation's outcome. */
export function reportComposerError({
  onError,
  event,
  cause,
}: {
  onError: ComposerOnError | undefined
  event: ComposerErrorEvent
  cause?: unknown
}) {
  try {
    onError?.(event, cause)
  } catch {
    // A reporting failure is not another composer failure.
  }
}

/** Intentional cancellation is not an operational failure. */
export function isComposerCancellation({cause}: {cause: unknown}) {
  return cause instanceof Error && cause.name === 'AbortError'
}
