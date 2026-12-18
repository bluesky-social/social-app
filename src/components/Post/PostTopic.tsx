import {View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {ArrowCornerDownRight_Stroke2_Corner3_Rounded as ArrowCornerIcon} from '#/components/icons/Arrow'
import {Text} from '#/components/Typography'

export function PostTopic({value}: {value: string}) {
  const t = useTheme()
  return (
    <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
      <ArrowCornerIcon
        aria-hidden
        width={14}
        fill={t.atoms.text_contrast_medium.color}
        style={[a.flex_shrink_0, {transform: [{translateY: -2}]}]}
      />
      <Text
        testID="postTopic"
        numberOfLines={1}
        style={[
          a.flex_shrink,
          a.text_sm,
          a.font_medium,
          a.leading_tight,
          t.atoms.text_contrast_high,
        ]}>
        {value}
      </Text>
    </View>
  )
}
