import {type Client} from '@atproto/lex'

import {getErrorStatus} from '#/lib/xrpc-error'
import {rememberPublishedTopics} from '#/view/com/composer/topics/recentTopics'
import {
  type ComposerOnError,
  reportComposerError,
} from '#/features/composer/errorReporting'
import {type ThreadPlan} from '#/features/composer/planner'
import {com} from '#/lexicons'

/**
 * The writer refused the plan before sending anything, so nothing was
 * written. Any other rejection may have committed.
 */
export class WritePreconditionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WritePreconditionError'
  }
}

/**
 * The server refused the write with a 4xx response (other than 408 or 499),
 * so nothing was written and the same plan can be retried. `cause` is the
 * original SDK error. Every other post-dispatch failure may have committed and
 * rethrows its raw cause.
 */
export class WriteRejectedError extends Error {
  readonly status: number

  constructor(status: number, cause: unknown) {
    super(`The server rejected the composer write (HTTP ${status})`, {cause})
    this.name = 'WriteRejectedError'
    this.status = status
  }
}

/**
 * Publish one successful thread plan through its authenticated PDS client.
 * Planning remains no-write; call this only from an explicit publish action,
 * never as a side effect of editing, planning, or saving a draft. Callers
 * must serialize or disable duplicate submissions.
 *
 * The plan must be successful, use `validate: true`, and match the signed-in
 * DID; otherwise this throws WritePreconditionError and sends nothing. It
 * sends the plan unchanged as one applyWrites and resolves with the post URIs
 * in thread order; report those with `store.reportPublished`. A 4xx refusal
 * throws WriteRejectedError and committed nothing. Any other failure
 * (transport, abort, 5xx, or a 408/499 timeout that may have come after the
 * PDS received the request) leaves the outcome ambiguous: retain this exact
 * plan for reconciliation and do not blindly retry or create a new plan with
 * different record keys, and report it with `store.reportPublishUncertain`.
 * This function never retries writes.
 *
 * After a confirmed write, the topics the plan wrote are saved as the
 * account's recent topics, like the existing composer. That save never fails
 * the publish; a failure is reported as `recent-topics-save-failed`.
 */
export async function writeThreadPlan({
  plan,
  pdsClient,
  onError,
}: {
  plan: ThreadPlan
  pdsClient: Client
  onError?: ComposerOnError
}): Promise<{uris: string[]}> {
  try {
    if (plan.ok !== true) {
      throw new WritePreconditionError(
        'Cannot write an unsuccessful thread plan',
      )
    }

    const did = pdsClient.did
    if (!did) {
      throw new WritePreconditionError(
        'An authenticated PDS account is required',
      )
    }
    if (did !== plan.input.repo) {
      throw new WritePreconditionError(
        'Thread plan repo does not match the authenticated PDS',
      )
    }
    if (plan.input.validate !== true) {
      throw new WritePreconditionError(
        'Thread plan must enable server-side validation',
      )
    }
  } catch (cause) {
    reportComposerError({
      onError,
      event: {
        source: 'writer',
        code: 'write-precondition-failed',
        kind: 'unexpected',
        recovery: 'none',
      },
      cause,
    })
    throw cause
  }

  try {
    await pdsClient.call(com.atproto.repo.applyWrites, plan.input)
  } catch (cause) {
    const status = getErrorStatus(cause)
    if (isDefiniteRejection(status)) {
      reportComposerError({
        onError,
        event: {
          source: 'writer',
          code: 'apply-writes-rejected',
          postIds: plan.posts.map(post => post.postId),
          kind: 'operational',
          recovery: 'retry',
        },
        cause,
      })
      throw new WriteRejectedError(status, cause)
    }
    /* Anything else after dispatch may have committed, including transport
     * aborts. Preserve the SDK error and exact plan for caller reconciliation. */
    reportComposerError({
      onError,
      event: {
        source: 'writer',
        code: 'apply-writes-failed',
        postIds: plan.posts.map(post => post.postId),
        kind: 'operational',
        recovery: 'reconcile',
      },
      cause,
    })
    throw cause
  }
  rememberPlannedTopics({plan, onError})
  return {uris: plan.posts.map(post => post.uri)}
}

/**
 * Topics are read from the written records, so a plan made without
 * `includeTopics` saves none. Reversed so the last post's topic ranks first,
 * matching the existing composer.
 */
function rememberPlannedTopics({
  plan,
  onError,
}: {
  plan: ThreadPlan
  onError?: ComposerOnError
}) {
  const topics = plan.posts.flatMap(post =>
    post.record.topic ? [post.record.topic.value] : [],
  )
  try {
    rememberPublishedTopics(plan.input.repo, topics.reverse())
  } catch (cause) {
    reportComposerError({
      onError,
      event: {
        source: 'writer',
        code: 'recent-topics-save-failed',
        kind: 'unexpected',
        recovery: 'none',
      },
      cause,
    })
  }
}

/**
 * applyWrites is atomic, so a 4xx response means nothing was written. The
 * exceptions are timeouts: a proxy can return 408 (Request Timeout) or 499
 * (client closed request) after forwarding the request to the PDS, so those
 * stay ambiguous.
 */
function isDefiniteRejection(status: number | undefined): status is number {
  return (
    status !== undefined &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 499
  )
}
