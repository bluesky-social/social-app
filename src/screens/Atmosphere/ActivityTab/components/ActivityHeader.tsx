import {PixelRatio, View} from 'react-native'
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
import {atoms as a, useAlf, useTheme} from '#/alf'
import {useNativeFontScale} from '#/alf/util/dimensions'
import {
  type AtmosphereProvider,
  getAtmosphereProvider,
} from '#/components/atmosphere/providers'
import {AvatarStack} from '#/components/AvatarStack'
import {sizes} from '#/components/icons/common'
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

/** Centers the app marks on text_sm's cap height rather than its baseline. */
const INLINE_ICON_OFFSET = 1.5

export function AppName({
  app,
  color,
  size = 'sm',
  children,
}: {
  app: AtmosphereProvider
  /** Defaults to the surrounding metadata's text color. */
  color?: string
  /**
   * Must match the surrounding text, since `Text` applies its own default
   * size rather than inheriting.
   */
  size?: 'xs' | 'sm'
  children: React.ReactNode
}) {
  const t = useTheme()
  const textColor = color ?? t.atoms.text_contrast_medium.color
  const {fonts} = useAlf()
  const nativeFontScale = useNativeFontScale()
  const textSize = size === 'xs' ? a.text_xs : a.text_sm
  /** The icon and its offset are tuned for text_sm. */
  const sizeRatio = textSize.fontSize / a.text_sm.fontSize
  const scaleMultiplier = fonts.scaleMultiplier * nativeFontScale * sizeRatio
  /** Inline views do not inherit the surrounding text's font scaling. */
  const iconSize = PixelRatio.roundToNearestPixel(sizes.xs * scaleMultiplier)

  return (
    <Text style={[textSize, a.font_semi_bold, {color: textColor}]}>
      <app.Icon
        width={iconSize}
        fill={textColor}
        style={{
          transform: [{translateY: INLINE_ICON_OFFSET * scaleMultiplier}],
        }}
      />
      {/* Keep the icon and name on the same line. */}
      {'\u00a0'}
      {children}
    </Text>
  )
}
