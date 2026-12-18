import {
  mergeModUIResults,
  moderatePost,
  moderateProfile,
  ModerationDecision,
  type ModerationOpts,
  type ModerationUI,
} from '@bsky/sdk/moderation'

import {type AtmosphereContent} from '#/components/atmosphere/content'
import {moderateAtmosphereContent} from '#/components/atmosphere/moderation'
import {type app} from '#/lexicons'
import type * as bsky from '#/types/bsky'

/**
 * Moderation for one activity card: its content (and the content's owner),
 * an article's publisher, and the actor who did the activity, when known.
 */
export function moderateActivity(
  content: AtmosphereContent,
  actor: bsky.profile.AnyProfileView | undefined,
  opts: ModerationOpts,
  /** The post whose image the card borrows, if any. */
  imagePost?: app.bsky.feed.defs.PostView,
): ModerationUI {
  const decision = ModerationDecision.merge(
    moderateAtmosphereContent(content, opts),
    actor ? moderateProfile(actor, opts) : undefined,
  )
  return mergeModUIResults(
    decision.ui('contentList'),
    decision.ui('contentMedia'),
    // Only the image is borrowed, so the post's text moderation doesn't apply.
    imagePost && moderatePost(imagePost, opts).ui('contentMedia'),
  )
}
