import {
  moderateProfile,
  ModerationDecision,
  type ModerationOpts,
  type ModerationUI,
} from '@bsky/sdk/moderation'

import {moderateExternalView} from '#/lib/moderation/moderateExternalView'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import type * as bsky from '#/types/bsky'

/**
 * Moderation for a content card's record and its owner, plus an article's
 * publisher. Surfaces merge in whatever else they show alongside it.
 */
export function moderateAtmosphereContent(
  content: AtmosphereContent,
  opts: ModerationOpts,
): ModerationDecision {
  return ModerationDecision.merge(
    moderateExternalView(content.view, opts),
    content.type === 'article' && content.view.publisher
      ? moderateExternalView(content.view.publisher, opts)
      : undefined,
  )
}

/**
 * Cards we drop before rendering: filtered from lists (mutes, muted words,
 * labels set to hide), or blurred with no way for the user to reveal them.
 * Blurs the user can click through still render.
 */
export function isModerationHidden(moderation: ModerationUI): boolean {
  return moderation.filter || (moderation.blur && moderation.noOverride)
}

/**
 * Actors we leave out of a card's supporting cast, such as the people named
 * in an article's social proof. They still count toward "+N".
 */
export function isActorHidden(
  actor: bsky.profile.AnyProfileView,
  opts: ModerationOpts,
): boolean {
  return isModerationHidden(moderateProfile(actor, opts).ui('profileList'))
}
