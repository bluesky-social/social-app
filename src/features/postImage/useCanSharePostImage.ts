import {
  moderatePost,
  moderateViewExternal,
  type ModerationOpts,
} from '@bsky/sdk/moderation'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useAnalytics} from '#/analytics'
import {IS_NATIVE} from '#/env'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

/**
 * Whether a post can be shared as an image. Not for posts that would be
 * blurred, or from authors who've asked not to be shown to logged-out people:
 * an image outlives both. The same goes for a post it quotes. Behind
 * `post_image:enable`.
 */
export function useCanSharePostImage(post: app.bsky.feed.defs.PostView) {
  const ax = useAnalytics()
  const moderationOpts = useModerationOpts()
  if (!IS_NATIVE || !moderationOpts) return false
  if (!ax.features.enabled(ax.features.PostImageEnable)) return false
  return canSharePostImage(post, moderationOpts)
}

/** `useCanSharePostImage` for a given set of moderation options. */
export function canSharePostImage(
  post: app.bsky.feed.defs.PostView,
  moderationOpts: ModerationOpts,
) {
  const quoted = getQuotedPostView(post)
  return (
    isShareable(post, moderationOpts) &&
    (!quoted || isShareable(quoted, moderationOpts))
  )
}

function isShareable(
  post: app.bsky.feed.defs.PostView,
  moderationOpts: ModerationOpts,
) {
  const isLoggedInOnly = !!post.author.labels?.some(
    label => label.val === '!no-unauthenticated',
  )
  if (isLoggedInOnly) return false

  const moderation = moderatePost(post, moderationOpts)
  if (
    moderation.ui('contentList').blur ||
    moderation.ui('contentView').blur ||
    moderation.ui('contentMedia').blur
  ) {
    return false
  }

  /*
   * A link card can carry labels of its own, which `moderatePost` doesn't
   * cover. The feed blurs the card for them, but the story draws it as is.
   */
  const external = getExternalView(post)
  if (external?.labels?.length) {
    const decision = moderateViewExternal(external, moderationOpts)
    if (decision.ui('contentView').blur || decision.ui('contentMedia').blur) {
      return false
    }
  }
  return true
}

/** The link card the post embeds, if any, alone or alongside a quote. */
function getExternalView(
  post: app.bsky.feed.defs.PostView,
): app.bsky.embed.external.ViewExternal | undefined {
  const embed = post.embed
  const media = bsky.isType(app.bsky.embed.recordWithMedia.view, embed)
    ? embed.media
    : embed
  return bsky.isType(app.bsky.embed.external.view, media)
    ? media.external
    : undefined
}

/**
 * The post this one quotes, as a post view. Moderating the quoting post only
 * downgrades the quote's labels (they'd blur the quote, not the whole post),
 * so the quote needs its own check before it's drawn into the image.
 */
export function getQuotedPostView(
  post: app.bsky.feed.defs.PostView,
): app.bsky.feed.defs.PostView | undefined {
  const record = getQuotedRecord(post)
  if (!record) return
  return {
    ...record,
    $type: 'app.bsky.feed.defs#postView',
    record: record.value,
    embed: record.embeds?.[0],
  }
}

/** The post this one quotes, as the embed carries it. */
export function getQuotedRecord(
  post: app.bsky.feed.defs.PostView,
): app.bsky.embed.record.ViewRecord | undefined {
  const embed = post.embed
  const record = bsky.isType(app.bsky.embed.record.view, embed)
    ? embed.record
    : bsky.isType(app.bsky.embed.recordWithMedia.view, embed)
      ? embed.record.record
      : undefined
  if (!record || !bsky.isType(app.bsky.embed.record.viewRecord, record)) return
  return record
}
