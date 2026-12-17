import {View} from 'react-native'
import {Image} from 'expo-image'
import {Plural} from '@lingui/react/macro'

import {toNiceDomain} from '#/lib/strings/url-helpers'
import {atoms as a, useTheme} from '#/alf'
import {AvatarStack} from '#/components/AvatarStack'
import {ChainLink_Stroke2_Corner0_Rounded as ChainLinkIcon} from '#/components/icons/ChainLink'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import {useAtmosphereAppCategories} from './appCategories'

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
        <View style={[a.flex_row, a.align_center, a.gap_sm]}>
          <Text
            emoji
            numberOfLines={1}
            style={[a.flex_shrink, a.font_bold, a.leading_snug, titleStyle]}>
            {app.title}
          </Text>
          {category ? (
            <View
              style={[
                a.flex_shrink_0,
                a.px_sm,
                a.py_2xs,
                a.rounded_full,
                t.atoms.bg_contrast_200,
                {backgroundColor: t.palette.primary_100},
              ]}>
              <Text
                numberOfLines={1}
                style={[
                  a.text_xs,
                  a.font_medium,
                  {color: t.palette.primary_700},
                ]}>
                {category}
              </Text>
            </View>
          ) : undefined}
        </View>
        {app.url ? (
          <View style={[a.flex_row, a.align_center, a.gap_xs]}>
            <ChainLinkIcon
              size="xs"
              fill={t.atoms.text_contrast_medium.color}
            />
            <Text
              emoji
              numberOfLines={1}
              style={[a.flex_1, a.text_sm, t.atoms.text_contrast_medium]}>
              {toNiceDomain(app.url)}
            </Text>
          </View>
        ) : undefined}
      </View>
    </View>
  )
}

export function AppFollowers({
  profile,
  color,
}: {
  profile?: app.bsky.actor.defs.ProfileViewDetailed
  /** Text color when rendered on a colored surface. */
  color?: string
}) {
  const t = useTheme()
  const followers = profile?.viewer?.knownFollowers?.followers ?? []
  if (profile?.followersCount == null && !followers.length) return null

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      {followers.length > 0 ? (
        <AvatarStack profiles={followers.slice(0, 3)} size={18} />
      ) : undefined}
      {profile?.followersCount != null ? (
        <Text
          numberOfLines={1}
          style={[
            a.flex_shrink,
            a.text_xs,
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
