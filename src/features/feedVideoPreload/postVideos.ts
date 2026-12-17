import {
  moderatePost,
  type ModerationDecision,
  type ModerationOpts,
  type ModerationUI,
} from '@bsky/sdk/moderation'

import {isJustAMute} from '#/lib/moderation'
import {type app} from '#/lexicons'
import {type Embed, parseEmbed} from '#/types/bsky/post'

type ViewRecord = app.bsky.embed.record.ViewRecord

/** Moderates a quoted post the way `QuoteEmbed` does. */
export type ModerateQuote = (
  quote: ViewRecord,
) => ModerationDecision | undefined

/**
 * The playlist URLs of the videos a feed post shows, in on-screen order: its
 * own media first, then a quoted post's. Media that moderation hides behind a
 * cover is left out, as it doesn't play until the reader reveals it. Mirrors
 * how `PostFeedItem` and `Embed` render, see `ContentHider` there.
 */
export function getPostVideos(
  post: app.bsky.feed.defs.PostView,
  moderation: ModerationDecision,
  moderateQuote: ModerateQuote,
): string[] {
  // PostFeedItem hides the whole post body, embed included, behind this.
  if (isHidden(moderation.ui('contentList'), {ignoreMute: true})) {
    return []
  }

  const urls: string[] = []
  const embed = parseEmbed(post.embed)
  const media = embed.type === 'post_with_media' ? embed.media : embed
  const record = embed.type === 'post_with_media' ? embed.view : embed

  if (
    media.type === 'video' &&
    !isHidden(moderation.ui('contentMedia'), {ignoreMute: false})
  ) {
    urls.push(media.view.playlist)
  }

  if (record.type === 'post') {
    const quoted = getQuotedVideo(record.view, moderateQuote)
    if (quoted) urls.push(quoted)
  }

  return urls
}

function getQuotedVideo(
  quote: ViewRecord,
  moderateQuote: ModerateQuote,
): string | undefined {
  const embed = parseEmbed(quote.embeds?.[0])
  // A quote's own quote isn't shown in feeds, but its media is.
  const media: Embed = embed.type === 'post_with_media' ? embed.media : embed
  if (media.type !== 'video') return undefined

  const moderation = moderateQuote(quote)
  if (
    moderation &&
    (isHidden(moderation.ui('contentList'), {ignoreMute: false}) ||
      isHidden(moderation.ui('contentMedia'), {ignoreMute: false}))
  ) {
    return undefined
  }
  return media.view.playlist
}

function isHidden(modui: ModerationUI, {ignoreMute}: {ignoreMute: boolean}) {
  return modui.blur && !(ignoreMute && isJustAMute(modui))
}

/**
 * Returns a `ModerateQuote` that moderates each quoted post once per set of
 * moderation options. Quotes are moderated on the fly when they render, so
 * there's no decision in the feed data to reuse.
 */
export function createQuoteModerator(): (
  moderationOpts: ModerationOpts | undefined,
) => ModerateQuote {
  const cache = new WeakMap<
    ViewRecord,
    {opts: ModerationOpts; decision: ModerationDecision}
  >()
  return moderationOpts => quote => {
    if (!moderationOpts) return undefined
    const cached = cache.get(quote)
    if (cached?.opts === moderationOpts) return cached.decision
    const decision = moderatePost(
      {
        ...quote,
        $type: 'app.bsky.feed.defs#postView',
        record: quote.value,
        embed: quote.embeds?.[0],
      },
      moderationOpts,
    )
    cache.set(quote, {opts: moderationOpts, decision})
    return decision
  }
}
