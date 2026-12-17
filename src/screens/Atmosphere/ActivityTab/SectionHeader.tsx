import {View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {Text} from '#/components/Typography'

/** Titles the feed rows below it, such as a date section or an interstitial. */
export function SectionHeader({
  title,
  subtitle,
  description,
  divider,
  testID,
}: {
  title: string
  /** Above the title, in smaller text. */
  subtitle?: string
  /** Below the title, explaining what follows. */
  description?: string
  /**
   * Whether to separate it from the row above with a border. Not needed for
   * the first row, or below a row with its own border.
   */
  divider: boolean
  testID?: string
}) {
  const t = useTheme()

  return (
    <View
      testID={testID}
      style={[
        a.gap_2xs,
        a.px_lg,
        a.pb_xs,
        divider
          ? [a.mt_md, a.pt_4xl, a.border_t, t.atoms.border_contrast_low]
          : a.pt_2xl,
      ]}>
      {subtitle && (
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          {subtitle}
        </Text>
      )}
      <Text role="heading" style={[a.text_xl, a.font_bold, t.atoms.text]}>
        {title}
      </Text>
      {description && (
        <Text
          style={[
            a.pt_xs,
            a.text_sm,
            a.leading_snug,
            t.atoms.text_contrast_medium,
          ]}>
          {description}
        </Text>
      )}
    </View>
  )
}
