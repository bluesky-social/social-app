import {useSyncExternalStore} from 'react'
import {type AtUriString} from '@atproto/syntax'
import {type QueryClient} from '@tanstack/react-query'

import {getEntityStore, useEntityStore} from '#/state/entities'
import {inheritFetchedAt} from '#/state/entities/fetchedAt'
import {resolveShadow} from '#/state/entities/ShadowTable'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {castAsShadow, type Shadow} from './types'
export type {Shadow} from './types'

/**
 * `'pending'` is the optimistic sentinel written before the real record uri
 * comes back, so the two uri slots admit it alongside a real at-uri.
 */
export interface PostShadow {
  likeUri: AtUriString | 'pending' | undefined
  repostUri: AtUriString | 'pending' | undefined
  isDeleted: boolean
  embed:
    app.bsky.embed.record.View | app.bsky.embed.recordWithMedia.View | undefined
  pinned: boolean
  optimisticReplyCount: number | undefined
  bookmarked: boolean | undefined
  edit:
    | {
        cid: app.bsky.feed.defs.PostView['cid']
        record: app.bsky.feed.defs.PostView['record']
        editedAt: NonNullable<app.bsky.feed.defs.PostView['editedAt']>
        embed: app.bsky.feed.defs.PostView['embed']
      }
    | undefined
}

export const POST_TOMBSTONE = Symbol('PostTombstone')

/**
 * Use with caution! Returns the raw shadow fields that still apply to `post`.
 * Prefer using `usePostShadow`.
 */
export function dangerousGetPostShadow(
  queryClient: QueryClient,
  post: app.bsky.feed.defs.PostView,
) {
  return resolveShadow(getEntityStore(queryClient).posts.get(post.uri), post)
}

/**
 * Non-reactive `usePostShadow`, for callbacks that read a post outside render.
 */
export function getShadowedPost(
  post: app.bsky.feed.defs.PostView,
): Shadow<app.bsky.feed.defs.PostView> | typeof POST_TOMBSTONE {
  const shadow = shadows.get(post)
  return shadow ? mergeShadow(post, shadow) : castAsShadow(post)
}

export function usePostShadow(
  post: app.bsky.feed.defs.PostView,
): Shadow<app.bsky.feed.defs.PostView> | typeof POST_TOMBSTONE {
  const {posts} = useEntityStore()
  const entry = useSyncExternalStore(
    onChange => posts.subscribe(post.uri, onChange),
    () => posts.get(post.uri),
  )
  const shadow = resolveShadow(entry, post)
  return shadow ? mergeShadow(post, shadow) : castAsShadow(post)
}

export function mergeShadow(
  post: app.bsky.feed.defs.PostView,
  shadow: Partial<PostShadow>,
): Shadow<app.bsky.feed.defs.PostView> | typeof POST_TOMBSTONE {
  if (shadow.isDeleted) {
    return POST_TOMBSTONE
  }

  let likeCount = post.likeCount ?? 0
  if ('likeUri' in shadow) {
    const wasLiked = !!post.viewer?.like
    const isLiked = !!shadow.likeUri
    if (wasLiked && !isLiked) {
      likeCount--
    } else if (!wasLiked && isLiked) {
      likeCount++
    }
    likeCount = Math.max(0, likeCount)
  }

  let bookmarkCount = post.bookmarkCount ?? 0
  if ('bookmarked' in shadow) {
    const wasBookmarked = !!post.viewer?.bookmarked
    const isBookmarked = !!shadow.bookmarked
    if (wasBookmarked && !isBookmarked) {
      bookmarkCount--
    } else if (!wasBookmarked && isBookmarked) {
      bookmarkCount++
    }
    bookmarkCount = Math.max(0, bookmarkCount)
  }

  let repostCount = post.repostCount ?? 0
  if ('repostUri' in shadow) {
    const wasReposted = !!post.viewer?.repost
    const isReposted = !!shadow.repostUri
    if (wasReposted && !isReposted) {
      repostCount--
    } else if (!wasReposted && isReposted) {
      repostCount++
    }
    repostCount = Math.max(0, repostCount)
  }

  let replyCount = post.replyCount ?? 0
  if ('optimisticReplyCount' in shadow) {
    replyCount = shadow.optimisticReplyCount ?? replyCount
  }

  let embed: typeof post.embed
  if ('embed' in shadow) {
    if (
      (bsky.isType(app.bsky.embed.record.view, post.embed) &&
        bsky.isType(app.bsky.embed.record.view, shadow.embed)) ||
      (bsky.isType(app.bsky.embed.recordWithMedia.view, post.embed) &&
        bsky.isType(app.bsky.embed.recordWithMedia.view, shadow.embed))
    ) {
      /*
       * `isType` asserts a present, matching `$type` at runtime but narrows to
       * the schema's input type, whose `$type` is optional - so the value does
       * not satisfy the `$Typed` arm of `PostView['embed']` without this cast.
       */
      embed = shadow.embed as typeof post.embed
    }
  }

  /*
   * Only apply the edit while the post view still shows the version it was
   * made against. Once a refetch brings the edited version, it wins.
   */
  const edit = shadow.edit && !post.editedAt ? shadow.edit : undefined

  /*
   * Inherits the fetch time so that passing the merged post into another
   * `usePostShadow` releases the same fields instead of reapplying them all.
   */
  const merged = inheritFetchedAt(post, {
    ...post,
    ...(edit && {
      cid: edit.cid,
      record: edit.record,
      editedAt: edit.editedAt,
    }),
    embed: embed || edit?.embed || post.embed,
    likeCount: likeCount,
    repostCount: repostCount,
    replyCount: replyCount,
    bookmarkCount: bookmarkCount,
    viewer: {
      ...(post.viewer || {}),
      /*
       * The optimistic `'pending'` sentinel is not a real at-uri; consumers only
       * test these for presence while the write is in flight.
       */
      like: (('likeUri' in shadow ? shadow.likeUri : post.viewer?.like) ??
        undefined) as AtUriString | undefined,
      repost: (('repostUri' in shadow
        ? shadow.repostUri
        : post.viewer?.repost) ?? undefined) as AtUriString | undefined,
      pinned: 'pinned' in shadow ? shadow.pinned : post.viewer?.pinned,
      bookmarked:
        'bookmarked' in shadow ? shadow.bookmarked : post.viewer?.bookmarked,
    },
  })
  return castAsShadow(merged)
}

/**
 * The post record to render: the shadow's, if the viewer just edited the post,
 * otherwise `record`. Components that take the record separately from the
 * post view need this to show an edit before the AppView has indexed it.
 */
export function getShadowedPostRecord<Record extends app.bsky.feed.post.Main>(
  post: Shadow<app.bsky.feed.defs.PostView>,
  record: Record,
): Record {
  if (post.record === record || !bsky.isType(app.bsky.feed.post, post.record)) {
    return record
  }
  return post.record as Record
}

export function updatePostShadow(
  queryClient: QueryClient,
  uri: string,
  value: Partial<PostShadow>,
) {
  getEntityStore(queryClient).posts.update(uri, value)
}
