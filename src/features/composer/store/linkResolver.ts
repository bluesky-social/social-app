/*
 * Link resolution with supersession and failure classification.
 *
 * This module is deliberately independent of the composer store: it knows
 * nothing about posts, slots, or store state, only keyed requests. That keeps
 * it movable to `#/lib` if another surface needs the same behavior.
 *
 * Failures are classified once: `embedding-disabled`,
 * `quote-author-blocked`, and `post-not-found` are permanent, and anything
 * else is a retryable `unknown`. That includes an `AbortError` from a transport timeout, since
 * the resolver's own cancellations never surface as results.
 *
 * Each external link's thumbnail is a fresh file the resolver owns. A
 * superseded or cancelled result releases its thumbnail at once, since nothing
 * else saw it. Every other thumbnail is released on `destroy`, not when its
 * card leaves the composition, because a plan may still be uploading it.
 */
import {
  EmbeddingDisabledError,
  type LinkResolvers,
  PostNotFoundError,
  type ResolvedLink,
  resolveLink,
} from '#/lib/api/resolve'
import {releaseLinkThumbnail} from '#/features/composer/store/uploads/mediaRelease'
import {type app} from '#/lexicons'

/**
 * Embedding-disabled, quote-author-blocked, and post-not-found are permanent;
 * unknown failures can be retried. The appview omits posts hidden by a block,
 * so a quote of a blocked author usually fails as post-not-found.
 */
export type LinkResolutionErrorCode =
  'embedding-disabled' | 'quote-author-blocked' | 'post-not-found' | 'unknown'

export type LinkResolution =
  | {ok: true; link: ResolvedLink}
  | {
      ok: false
      code: LinkResolutionErrorCode
      /**
       * Whether the failure is worth retrying. Embedding-disabled (the author
       * has forbidden quoting), quote-author-blocked, and post-not-found are
       * permanent; anything else is a transient or unknown failure.
       */
      retryable: boolean
      /** The raw thrown value; untrusted, so keep it out of displayed state. */
      cause: unknown
    }

/** One resolution request; its identity is what makes it current or stale. */
export type LinkRequest = {
  /**
   * Settles with the classified result, or undefined when the request was
   * superseded, cancelled, or destroyed before the network call settled.
   * Never rejects: synchronous throws and rejections become failures.
   */
  result: Promise<LinkResolution | undefined>
  /**
   * Whether this is still the live request for its key. A request stays live
   * after it settles, until a newer request or a cancel for the same key
   * replaces it, so callers check this when they apply the result: anything
   * that ran in between (another request for the same URI, say) makes it
   * stale.
   */
  isCurrent(): boolean
}

export type LinkResolver = {
  /** Resolve `uri` for `key`, superseding any earlier request for that key. */
  resolve(args: {key: string; uri: string}): LinkRequest
  /** Drop the in-flight request for `key`, if any. */
  cancel(args: {key: string}): void
  /**
   * Drop everything and release every thumbnail handed out; later resolve
   * calls resolve to undefined. Idempotent.
   */
  destroy(): void
}

/**
 * Whether a post cannot be quoted because the viewer blocks its author, is
 * blocked by them, or blocks them through a list. Only posts are checked;
 * feeds, lists, and starter packs by a blocked creator stay attachable.
 */
export function isQuoteAuthorBlocked({
  post,
}: {
  post: app.bsky.feed.defs.PostView | undefined
}): boolean {
  /* Appview responses skip schema validation, so tolerate missing fields. */
  const viewer = post?.author?.viewer
  return !!(viewer?.blocking || viewer?.blockedBy || viewer?.blockingByList)
}

/** Classify a successful `resolveLink` result, refusing blocked quotes. */
function classifyResolvedLink({link}: {link: ResolvedLink}): LinkResolution {
  if (
    link.type === 'record' &&
    link.kind === 'post' &&
    isQuoteAuthorBlocked({post: link.view})
  ) {
    return {
      ok: false,
      code: 'quote-author-blocked',
      retryable: false,
      cause: new Error('The quoted post author is blocked'),
    }
  }
  return {ok: true, link}
}

/** Classify a thrown error from `resolveLink` into a failure result. */
function classifyFailure({cause}: {cause: unknown}): LinkResolution {
  if (cause instanceof EmbeddingDisabledError) {
    return {ok: false, code: 'embedding-disabled', retryable: false, cause}
  }
  if (cause instanceof PostNotFoundError) {
    return {ok: false, code: 'post-not-found', retryable: false, cause}
  }
  return {ok: false, code: 'unknown', retryable: true, cause}
}

export function createLinkResolver({
  resolvers,
  resolve = resolveLink,
  releaseThumbnail = releaseLinkThumbnail,
}: {
  resolvers: LinkResolvers
  /** Override the network call; useful for deterministic tests. */
  resolve?: typeof resolveLink
  /** Override thumbnail deletion; useful for tests. */
  releaseThumbnail?: (thumb: {path: string}) => void
}): LinkResolver {
  /**
   * The live request token per key. A token is kept after its request
   * settles and only replaced by a newer request or removed by a cancel.
   */
  const current = new Map<string, object>()
  /** Thumbnails of results handed to the caller, released on destroy. */
  const thumbnails = new Set<string>()
  let destroyed = false

  return {
    resolve({key, uri}) {
      const token = {}
      const isCurrent = () => current.get(key) === token
      if (destroyed) return {result: Promise.resolve(undefined), isCurrent}
      current.set(key, token)

      const settle = ({result}: {result: LinkResolution}) => {
        const path = result.ok ? thumbnailPath({link: result.link}) : undefined
        if (!isCurrent()) {
          if (path) releaseThumbnail({path})
          return undefined
        }
        if (path) thumbnails.add(path)
        return result
      }
      try {
        return {
          result: resolve(resolvers, uri).then(
            link => settle({result: classifyResolvedLink({link})}),
            cause => settle({result: classifyFailure({cause})}),
          ),
          isCurrent,
        }
      } catch (cause) {
        /*
         * A synchronous throw is treated like a rejection. Settle on a later
         * turn so the caller can still cancel or supersede after resolve()
         * returns.
         */
        return {
          result: Promise.resolve().then(() =>
            settle({result: classifyFailure({cause})}),
          ),
          isCurrent,
        }
      }
    },
    cancel({key}) {
      current.delete(key)
    },
    destroy() {
      destroyed = true
      current.clear()
      for (const path of thumbnails) releaseThumbnail({path})
      thumbnails.clear()
    },
  }
}

/** The local thumbnail file of an external link card, if it has one. */
function thumbnailPath({link}: {link: ResolvedLink}) {
  return link.type === 'external' ? link.thumb?.source.path : undefined
}
