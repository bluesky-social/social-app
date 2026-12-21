import {View} from 'react-native'
import {SiftItem} from '@bsky.app/sift'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, useTheme} from '#/alf'
import {ArrowCornerDownRight_Stroke2_Corner3_Rounded as ArrowCornerIcon} from '#/components/icons/Arrow'
import {Trending3_Stroke2_Corner1_Rounded as TrendingIcon} from '#/components/icons/Trending'
import {Text} from '#/components/Typography'
import {type AutocompleteItemProps, type AutocompleteTopic} from './types'

export function AutocompleteItemTopic({
  active,
  item,
  props,
}: AutocompleteItemProps) {
  const t = useTheme()
  const {t: l} = useLingui()
  if (item.type !== 'topic') return null

  return (
    <View
      style={[
        item.startsSection && a.border_t,
        item.endsSection && a.border_b,
        {borderColor: t.palette.contrast_50},
      ]}>
      {item.startsSection && (
        <Text
          style={[
            a.px_md,
            a.pt_sm,
            a.text_sm,
            a.font_semi_bold,
            t.atoms.text_contrast_medium,
          ]}>
          {l`Topics`}
        </Text>
      )}
      <TopicSuggestion topic={item}>
        {(label, content) => (
          <SiftItem
            {...props}
            accessibilityLabel={label}
            accessibilityHint={undefined}
            style={({hovered, pressed}) => [
              a.flex_row,
              a.align_center,
              a.gap_xs,
              a.px_md,
              a.py_sm,
              (active || hovered || pressed) && t.atoms.bg_contrast_25,
            ]}>
            {content}
          </SiftItem>
        )}
      </TopicSuggestion>
    </View>
  )
}

export function TopicSuggestion({
  topic: {value, postCount, trending},
  children,
}: {
  topic: AutocompleteTopic
  children: (label: string, content: React.ReactElement) => React.ReactNode
}) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const Icon = trending ? TrendingIcon : ArrowCornerIcon
  const color = trending
    ? t.palette.primary_500
    : t.atoms.text_contrast_high.color
  const count = formatCount(i18n, postCount)
  const countLabel = plural(postCount, {one: '# post', other: `${count} posts`})
  const label = trending
    ? l`View trending topic ${value}, ${countLabel}`
    : l`View topic ${value}, ${countLabel}`

  return children(
    label,
    <>
      <Icon aria-hidden width={14} fill={color} style={a.flex_shrink_0} />
      <Text
        numberOfLines={1}
        style={[a.flex_shrink, a.text_sm, a.font_medium, {color}]}>
        {value}
      </Text>
      <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>{count}</Text>
    </>,
  )
}
