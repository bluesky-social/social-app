import {View} from 'react-native'
import {Image} from 'expo-image'
import {Plural} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {AvatarStack} from '#/components/AvatarStack'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import {useAtmosphereAppCategories} from './categories'

export function AppIdentity({
  app,
  size = 'lg',
}: {
  app: app.bsky.unspecced.getAtmosphereApps.AppCard
  size?: 'sm' | 'lg'
}) {
  const t = useTheme()
  const categories = useAtmosphereAppCategories()
  const category = categories.find(({key}) => key === app.category)?.label
  const {logoSize, titleStyle} = {
    sm: {logoSize: 48, titleStyle: a.text_lg},
    lg: {logoSize: 64, titleStyle: a.text_2xl},
  }[size]

  return (
    <View style={[a.flex_row, a.align_center, a.gap_md]}>
      {app.logo ? (
        <View style={[a.relative, {width: logoSize, height: logoSize}]}>
          <Image
            source={app.logo}
            contentFit="cover"
            style={[a.rounded_lg, {width: logoSize, height: logoSize}]}
            accessible={false}
          />
          <MediaInsetBorder style={a.rounded_lg} />
        </View>
      ) : undefined}
      <View style={[a.flex_1, a.gap_2xs]}>
        <Text
          emoji
          numberOfLines={1}
          style={[a.font_bold, a.leading_snug, titleStyle]}>
          {app.title}
        </Text>
        {category ? (
          <Text
            numberOfLines={1}
            style={[a.text_sm, t.atoms.text_contrast_medium]}>
            {category}
          </Text>
        ) : undefined}
      </View>
    </View>
  )
}

export function AppFollowers({
  profile,
  size = 'md',
  color,
  borderColor,
}: {
  profile?: app.bsky.actor.defs.ProfileViewDetailed
  size?: 'sm' | 'md'
  /** The count's color, e.g. on a colored card. */
  color?: string
  /** Rings each face, e.g. in a colored card's color. */
  borderColor?: string
}) {
  const t = useTheme()
  const followers = profile?.viewer?.knownFollowers?.followers ?? []
  if (profile?.followersCount == null && !followers.length) return null

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      {followers.length > 0 ? (
        <AvatarStack
          profiles={followers.slice(0, 3)}
          size={18}
          backgroundColor={borderColor}
        />
      ) : undefined}
      {profile?.followersCount != null ? (
        <Text
          numberOfLines={1}
          style={[
            a.flex_shrink,
            size === 'sm' ? a.text_xs : a.text_sm,
            a.leading_snug,
            t.atoms.text_contrast_medium,
            color && {color},
          ]}>
          <Plural
            value={profile.followersCount}
            one="# follower on Bluesky"
            other="# followers on Bluesky"
          />
        </Text>
      ) : undefined}
    </View>
  )
}
