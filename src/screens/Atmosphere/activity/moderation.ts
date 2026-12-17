import {
  mergeModUIResults,
  moderateProfile,
  ModerationDecision,
  type ModerationOpts,
  type ModerationUI,
} from '@bsky/sdk/moderation'

import {moderateExternalView} from '#/lib/moderation/moderateExternalView'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import type * as bsky from '#/types/bsky'

/**
 * Moderation for one activity card: its content (and the content's owner),
 * an article's publisher, and the actor who did the activity, when known.
 */
export function moderateActivity(
  content: AtmosphereContent,
  actor: bsky.profile.AnyProfileView | undefined,
  opts: ModerationOpts,
): ModerationUI {
  const decision = ModerationDecision.merge(
    moderateExternalView(content.view, opts),
    content.type === 'article' && content.view.publisher
      ? moderateExternalView(content.view.publisher, opts)
      : undefined,
    actor ? moderateProfile(actor, opts) : undefined,
  )
  return mergeModUIResults(
    decision.ui('contentList'),
    decision.ui('contentMedia'),
  )
}
