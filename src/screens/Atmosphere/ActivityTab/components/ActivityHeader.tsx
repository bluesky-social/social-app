import {View} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans} from '@lingui/react/macro'

import {formatTimeAgo} from '#/lib/hooks/useTimeAgo'
import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {TimeElapsed} from '#/view/com/util/TimeElapsed'
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {ActivitySentence} from '#/screens/Atmosphere/ActivityTab/components/ActivitySentence'
import {HEADER_AVATAR_SIZE} from '#/screens/Atmosphere/ActivityTab/const'
import {type ActivityCardRow} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {atoms as a, useTheme} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {useLogProfilePress} from '#/components/atmosphere/metrics/context'
import {
  type AtmosphereProvider,
  getAtmosphereProvider,
} from '#/components/atmosphere/providers'
import {InlineLinkText} from '#/components/Link'
import {ProfileHoverCard} from '#/components/ProfileHoverCard'
import {Text} from '#/components/Typography'
import {site, social} from '#/lexicons'

/** Matches `AvatarStack`'s default overlap and ring. */
const STACK_OVERLAP = HEADER_AVATAR_SIZE / 3
const STACK_RING = 1

export function ActivityHeader({
  row,
  position,
}: {
  row: ActivityCardRow
  /** The row's position in its list. */
  position: number
}) {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const logProfilePress = useLogProfilePress('activityHeader')
  const {actor, actors} = row
  const secondActor = actors[1]
  const app = getActivityApp(row)
  const appName = app?.name

  return (
    // Top-aligned, since names can wrap the sentence.
    <View style={[a.flex_row, a.align_start, a.gap_sm]}>
      {actors.length > 1 ? (
        <ActorAvatarStack actors={actors} />
      ) : (
        <PreviewableUserAvatar
          type="user"
          size={HEADER_AVATAR_SIZE}
          profile={actor}
          moderation={
            moderationOpts
              ? moderateProfile(actor, moderationOpts).ui('avatar')
              : undefined
          }
          onBeforePress={() => logProfilePress(actor.did)}
        />
      )}
      <View style={[a.flex_1]}>
        <Text
          emoji
          style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
          <ActivitySentence
            row={row}
            position={position}
            actor={<ActorName actor={actor} />}
            secondActor={
              secondActor ? <ActorName actor={secondActor} /> : undefined
            }
          />
        </Text>
        <TimeElapsed timestamp={row.indexedAt} timeToString={formatTimeAgo}>
          {({timeElapsed}) => (
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {app ? (
                <Trans comment='When and on which app the activity happened, e.g. "6h ago on pckt". {timeElapsed} is already translated. The app name includes its icon. You can reorder the time and app name, e.g. "<0>{appName}</0>で{timeElapsed}".'>
                  {timeElapsed} on <AppName app={app}>{appName}</AppName>
                </Trans>
              ) : (
                timeElapsed
              )}
            </Text>
          )}
        </TimeElapsed>
      </View>
    </View>
  )
}

/**
 * Overlapping avatars like `AvatarStack`, but each one links to its profile
 * with a hover card.
 */
function ActorAvatarStack({actors}: {actors: ActivityCardRow['actors']}) {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const logProfilePress = useLogProfilePress('activityHeader')

  return (
    <View style={[a.flex_row, a.align_center]}>
      {actors.map((actor, i) => (
        <View
          key={actor.did}
          style={[
            a.rounded_full,
            t.atoms.bg_contrast_25,
            {
              marginLeft: i ? -STACK_OVERLAP : 0,
              borderWidth: STACK_RING,
              borderColor: t.atoms.bg.backgroundColor,
              // Earlier avatars sit on top, as in `AvatarStack`.
              zIndex: actors.length - i,
            },
          ]}>
          <PreviewableUserAvatar
            type="user"
            size={HEADER_AVATAR_SIZE - STACK_RING * 2}
            profile={actor}
            moderation={
              moderationOpts
                ? moderateProfile(actor, moderationOpts).ui('avatar')
                : undefined
            }
            onBeforePress={() => logProfilePress(actor.did)}
          />
        </View>
      ))}
    </View>
  )
}

/** An actor's name in the header sentence, linked to their profile. */
function ActorName({actor}: {actor: ActivityCardRow['actor']}) {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const logProfilePress = useLogProfilePress('activityHeader')
  const name = sanitizeDisplayName(
    actor.displayName || sanitizeHandle(actor.handle),
    moderationOpts
      ? moderateProfile(actor, moderationOpts).ui('displayName')
      : undefined,
  )

  return (
    <ProfileHoverCard did={actor.did} inline>
      <InlineLinkText
        to={makeProfileLink(actor)}
        label={name}
        onPress={() => logProfilePress(actor.did)}
        emoji
        style={[a.text_sm, a.font_medium, t.atoms.text]}>
        {name}
      </InlineLinkText>
    </ProfileHoverCard>
  )
}

/**
 * The app an activity happened on, as attributed by the appview. Only records
 * that are published on an app name one. Graph records (recommends,
 * subscriptions) can be written from any app, so they never name one,
 * regardless of what they point at.
 */
function getActivityApp({
  collection,
  content,
}: ActivityCardRow): AtmosphereProvider | undefined {
  switch (collection) {
    case site.standard.document.$type:
      // For actor groups this is the newest article.
      if (content.type !== 'article') return undefined
      break
    case social.grain.gallery.$type:
      if (content.type !== 'gallery') return undefined
      break
    default:
      return undefined
  }
  return getAtmosphereProvider(content.view.providerId)
}
