import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useSession} from '#/state/session'
import {isActorHidden} from '#/components/atmosphere/moderation'
import {type app} from '#/lexicons'

type Profile = app.bsky.actor.defs.ProfileViewBasic

/**
 * People the viewer follows who liked something, leaving out the viewer and
 * moderated actors. `leadingProfiles` are already moderated and come first,
 * e.g. related activity from the same stretch of timeline.
 */
export function useKnownLikers(
  view: {viewer?: {knownLikers?: Profile[]}},
  leadingProfiles: Profile[] = [],
) {
  const moderationOpts = useModerationOpts()
  const {currentAccount} = useSession()

  const seen = new Set<string>()
  return [
    ...leadingProfiles,
    ...(view.viewer?.knownLikers ?? []).filter(
      profile => moderationOpts && !isActorHidden(profile, moderationOpts),
    ),
  ].filter(profile => {
    if (profile.did === currentAccount?.did || seen.has(profile.did)) {
      return false
    }
    seen.add(profile.did)
    return true
  })
}
