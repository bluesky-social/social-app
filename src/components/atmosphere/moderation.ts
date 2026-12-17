import {
  moderateProfile,
  type ModerationOpts,
  type ModerationUI,
} from '@bsky/sdk/moderation'

import type * as bsky from '#/types/bsky'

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
