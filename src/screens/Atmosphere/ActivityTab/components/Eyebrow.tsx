import {View} from 'react-native'

import {HEADER_AVATAR_SIZE} from '#/screens/Atmosphere/ActivityTab/const'
import {atoms as a, useTheme} from '#/alf'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {Text} from '#/components/Typography'

/**
 * Introduces a feed row that isn't the viewer's activity, like a
 * recommendation or an interstitial: an icon in a circle, a title, and an
 * optional line below it.
 */
export function Eyebrow({
  icon: Icon,
  titleText,
  subtitleText,
  heading = false,
  testID,
}: {
  icon: React.ComponentType<SVGIconProps>
  titleText: React.ReactNode
  subtitleText?: React.ReactNode
  /** Marks the title as a heading, for a section like an interstitial. */
  heading?: boolean
  testID?: string
}) {
  const t = useTheme()

  return (
    <View testID={testID} style={[a.flex_row, a.align_center, a.gap_sm]}>
      <View
        style={[
          a.align_center,
          a.justify_center,
          a.rounded_full,
          {
            width: HEADER_AVATAR_SIZE,
            height: HEADER_AVATAR_SIZE,
            backgroundColor: t.palette.primary_50,
          },
        ]}>
        <Icon size="sm" fill={t.palette.primary_500} />
      </View>
      <View style={[a.flex_1]}>
        <Text
          role={heading ? 'heading' : undefined}
          style={[a.text_sm, a.font_semi_bold, a.leading_snug]}>
          {titleText}
        </Text>
        {subtitleText && (
          <Text
            style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
            {subtitleText}
          </Text>
        )}
      </View>
    </View>
  )
}
