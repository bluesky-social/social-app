import {View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {ChevronRight_Stroke2_Corner0_Rounded as ChevronRightIcon} from '#/components/icons/Chevron'
import {Text} from '#/components/Typography'

export function PostTopic({
  value,
  large = false,
}: {
  value: string
  large?: boolean
}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.flex_shrink,
        a.gap_2xs,
        a.ml_2xs,
        {maxWidth: '40%'},
      ]}>
      <ChevronRightIcon
        aria-hidden
        size="xs"
        style={t.atoms.text_contrast_medium}
      />
      <Text
        testID="postTopic"
        emoji
        numberOfLines={1}
        style={[
          a.flex_shrink,
          large ? [a.text_lg, a.leading_snug] : [a.text_md, a.leading_tight],
          t.atoms.text_contrast_medium,
        ]}>
        {value}
      </Text>
    </View>
  )
}
