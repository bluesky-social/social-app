import {View} from 'react-native'
import {moderateProfile, type ModerationOpts} from '@bsky/sdk/moderation'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {makeProfileLink, makeTopicLink} from '#/lib/routes/links'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {formatCount} from '#/view/com/util/numeric/format'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, native, useTheme, web} from '#/alf'
import {Clock_Stroke2_Corner0_Rounded as RecentIcon} from '#/components/icons/Clock'
import {type Props as IconProps} from '#/components/icons/common'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as SearchIcon} from '#/components/icons/MagnifyingGlass'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import {Trending3_Stroke2_Corner1_Rounded as TrendingIcon} from '#/components/icons/Trending'
import {Link} from '#/components/Link'
import {Pressable} from '#/components/Pressable'
import {ProfileBadges} from '#/components/ProfileBadges'
import {Text} from '#/components/Typography'
import type * as bsky from '#/types/bsky'

const REMOVE_HIT_SIZE = 48

type SearchRowInteraction =
  | {onPress: () => void; renderOption?: never}
  | {
      onPress?: never
      renderOption: (
        label: string,
        content: (active: boolean) => React.ReactNode,
      ) => React.ReactNode
    }

export function SearchRow({
  name,
  label,
  detailText,
  leading,
  badges,
  icon = RecentIcon,
  trending = false,
  testID,
  to,
  onPress,
  renderOption,
  onRemove,
  removeLabel,
}: {
  name: string
  detailText?: React.ReactNode
  leading?: React.ReactNode
  badges?: React.ReactNode
  icon?: React.ComponentType<IconProps>
  trending?: boolean
  testID?: string
  onRemove?: () => void
  removeLabel?: string
} & (
  | ({label: string; to?: string} & SearchRowInteraction)
  | {label?: never; to?: never; onPress?: never; renderOption?: never}
)) {
  const t = useTheme()
  const {t: l} = useLingui()
  const Icon = icon
  const iconColor = trending
    ? t.palette.primary_500
    : t.atoms.text_contrast_medium.color
  const content = (active: boolean) => (
    <View
      style={[
        a.flex_1,
        a.flex_row,
        a.align_center,
        a.gap_md,
        a.pl_lg,
        renderOption && a.pr_lg,
        onRemove && web({paddingRight: REMOVE_HIT_SIZE + a.p_xs.padding}),
        a.py_sm,
        active && t.atoms.bg_contrast_25,
      ]}>
      {leading ?? (
        <View
          style={[
            a.align_center,
            a.justify_center,
            a.rounded_full,
            trending
              ? {backgroundColor: t.palette.primary_50}
              : t.atoms.bg_contrast_50,
            {width: 40, height: 40},
          ]}>
          <Icon aria-hidden size="sm" fill={iconColor} />
        </View>
      )}
      <View style={a.flex_1}>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          <Text
            numberOfLines={1}
            style={[a.flex_shrink, a.text_md, to && a.font_semi_bold]}>
            {name}
          </Text>
          {badges}
        </View>
        {detailText && (
          <Text
            numberOfLines={1}
            style={[a.text_sm, t.atoms.text_contrast_medium]}>
            {detailText}
          </Text>
        )}
      </View>
    </View>
  )

  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        onRemove && native(a.pr_xs),
        !onRemove && !renderOption && a.pr_lg,
      ]}>
      {renderOption ? (
        renderOption(label, content)
      ) : to ? (
        <Link
          testID={testID}
          to={to}
          label={label}
          onPress={onPress}
          style={a.flex_1}>
          {({hovered, pressed, focused}) =>
            content(hovered || pressed || focused)
          }
        </Link>
      ) : onPress ? (
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={undefined}
          onPress={onPress}
          style={a.flex_1}>
          {({hovered, pressed, focused}) =>
            content(Boolean(hovered || pressed || focused))
          }
        </Pressable>
      ) : (
        content(false)
      )}
      {onRemove && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={removeLabel ?? l`Remove ${name}`}
          accessibilityHint={undefined}
          onPress={onRemove}
          style={[
            a.align_center,
            a.justify_center,
            web([a.absolute, {right: a.p_xs.padding}]),
            {width: REMOVE_HIT_SIZE, height: REMOVE_HIT_SIZE},
          ]}>
          {({hovered, focused, pressed}) => (
            <View
              style={[
                a.align_center,
                a.justify_center,
                a.rounded_full,
                {width: 32, height: 32},
                (hovered || focused || pressed) && web(t.atoms.bg_contrast_50),
              ]}>
              <XIcon
                aria-hidden
                size="xs"
                fill={t.atoms.text_contrast_medium.color}
              />
            </View>
          )}
        </Pressable>
      )}
    </View>
  )
}

export function SearchProfileRow({
  profile,
  moderationOpts,
  testID,
  onRemove,
  ...interaction
}: {
  profile: bsky.profile.AnyProfileView
  moderationOpts: ModerationOpts
  testID?: string
  onRemove?: () => void
} & SearchRowInteraction) {
  const {t: l} = useLingui()
  const moderation = moderateProfile(profile, moderationOpts)
  const handle = sanitizeHandle(profile.handle, '@')
  const name = sanitizeDisplayName(
    profile.displayName || sanitizeHandle(profile.handle),
    moderation.ui('displayName'),
  )
  return (
    <SearchRow
      testID={testID}
      to={makeProfileLink(profile)}
      name={name}
      label={l`View profile for ${name}, ${handle}`}
      detailText={handle}
      badges={<ProfileBadges profile={profile} size="xs" />}
      leading={
        <UserAvatar
          avatar={profile.avatar}
          type={profile.associated?.labeler ? 'labeler' : 'user'}
          size={40}
          moderation={moderation.ui('avatar')}
        />
      }
      onRemove={onRemove}
      {...interaction}
    />
  )
}

export function SearchTopicRow({
  value,
  counts,
  recent = false,
  trending = false,
  onRemove,
  ...interaction
}: {
  value: string
  counts?: {postCount: number; postCountWindow: number}
  recent?: boolean
  trending?: boolean
  onRemove?: () => void
} & SearchRowInteraction) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const recentCount = counts?.postCountWindow ?? 0
  const total = counts?.postCount ?? 0
  const count = formatCount(i18n, recentCount || total)
  const posts = recentCount
    ? plural(recentCount, {
        one: '# recent post',
        other: `${count} recent posts`,
      })
    : plural(total, {one: '# post', other: `${count} posts`})
  const label = trending
    ? l`View trending topic ${value}`
    : l`View topic ${value}`
  return (
    <SearchRow
      to={makeTopicLink(value)}
      name={value}
      label={interaction.renderOption && counts ? l`${label}, ${posts}` : label}
      icon={trending ? TrendingIcon : recent ? RecentIcon : SearchIcon}
      trending={trending}
      detailText={
        trending && counts ? (
          <Trans>
            <Text style={{color: t.palette.primary_500}}>Trending</Text> ·{' '}
            {posts}
          </Trans>
        ) : counts ? (
          l`Topic · ${posts}`
        ) : (
          l`Topic`
        )
      }
      onRemove={onRemove}
      {...interaction}
    />
  )
}
