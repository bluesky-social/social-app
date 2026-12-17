import {View} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans} from '@lingui/react/macro'

import {formatTimeAgo} from '#/lib/hooks/useTimeAgo'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {TimeElapsed} from '#/view/com/util/TimeElapsed'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {type AtmosphereProvider} from '#/components/atmosphere/providers'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

/** The author's avatar and name, and when and where the gallery was posted. */
export function Author({
  profile,
  createdAt,
  provider,
}: {
  profile: app.bsky.actor.defs.ProfileViewBasic
  createdAt?: string
  provider?: AtmosphereProvider
}) {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const moderation = moderationOpts
    ? moderateProfile(profile, moderationOpts)
    : undefined
  const name = sanitizeDisplayName(
    profile.displayName || sanitizeHandle(profile.handle),
    moderation?.ui('displayName'),
  )

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <UserAvatar
        type="user"
        size={32}
        avatar={profile.avatar}
        moderation={moderation?.ui('avatar')}
      />
      <View style={[a.flex_1]}>
        <Text
          testID="galleryViewerAuthor"
          emoji
          numberOfLines={1}
          style={[
            a.text_md,
            a.font_semi_bold,
            a.leading_snug,
            {color: t.palette.white},
          ]}>
          {name}
        </Text>
        <PostedMeta createdAt={createdAt} provider={provider} />
      </View>
    </View>
  )
}

/** When and on which app the gallery was posted, or whichever is known. */
function PostedMeta({
  createdAt,
  provider,
}: {
  createdAt?: string
  provider?: AtmosphereProvider
}) {
  const t = useTheme()
  const style = [a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]

  if (!createdAt) {
    if (!provider) return null
    return (
      <Text numberOfLines={1} style={style}>
        <Trans comment='The app a photo gallery is on, e.g. "on Grain". The app name includes its icon.'>
          on <AppName app={provider}>{provider.name}</AppName>
        </Trans>
      </Text>
    )
  }

  return (
    <TimeElapsed timestamp={createdAt} timeToString={formatTimeAgo}>
      {({timeElapsed}) => (
        <Text numberOfLines={1} style={style}>
          {provider ? (
            <Trans comment='When and on which app a photo gallery was posted, e.g. "6h ago · on Grain". {timeElapsed} is already translated. The app name includes its icon.'>
              {timeElapsed} · on{' '}
              <AppName app={provider}>{provider.name}</AppName>
            </Trans>
          ) : (
            timeElapsed
          )}
        </Text>
      )}
    </TimeElapsed>
  )
}
