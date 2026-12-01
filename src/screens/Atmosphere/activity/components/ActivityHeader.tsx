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
import {useAtmosphereMetricContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {
  type AtmosphereProvider,
  getAtmosphereProvider,
} from '#/components/atmosphere/providers'
import {AvatarStack} from '#/components/AvatarStack'
import {InlineLinkText} from '#/components/Link'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {place, site, social} from '#/lexicons'
import {type ActivityCardRow} from '../rows'
import {ActivitySentence} from './ActivitySentence'

export function ActivityHeader({row}: {row: ActivityCardRow}) {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const logProfilePress = useLogProfilePress()
  const {actor, actors} = row
  const secondActor = actors[1]
  const app = getActivityApp(row)
  const appName = app?.name

  return (
    <View style={[a.flex_row, a.align_center, a.gap_md]}>
      {actors.length > 1 ? (
        /* The names link to each profile, so the stack is just decoration. */
        <AvatarStack profiles={actors} size={32} />
      ) : (
        <PreviewableUserAvatar
          type="user"
          size={32}
          profile={actor}
          moderation={
            moderationOpts
              ? moderateProfile(actor, moderationOpts).ui('avatar')
              : undefined
          }
          onBeforePress={() => logProfilePress(actor)}
        />
      )}
      <View style={[a.flex_1]}>
        <Text emoji style={[a.text_sm, a.leading_snug, t.atoms.text]}>
          <ActivitySentence
            row={row}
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

function useLogProfilePress() {
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  return (actor: ActivityCardRow['actor']) => {
    if (!metricContext) return
    ax.metric('atmosphere:profile:press', {
      ...metricContext,
      profileDid: actor.did,
      source: 'activityHeader',
    })
  }
}

/** An actor's name in the header sentence, linked to their profile. */
function ActorName({actor}: {actor: ActivityCardRow['actor']}) {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const logProfilePress = useLogProfilePress()
  const name = sanitizeDisplayName(
    actor.displayName || sanitizeHandle(actor.handle),
    moderationOpts
      ? moderateProfile(actor, moderationOpts).ui('displayName')
      : undefined,
  )

  return (
    <InlineLinkText
      to={makeProfileLink(actor)}
      label={name}
      onPress={() => logProfilePress(actor)}
      emoji
      disableUnderline
      style={[a.text_sm, a.font_semi_bold, t.atoms.text]}>
      {name}
    </InlineLinkText>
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
    case place.stream.livestream.$type:
      if (content.type !== 'livestream') return undefined
      break
    default:
      return undefined
  }
  return getAtmosphereProvider(content.view.providerId)
}
