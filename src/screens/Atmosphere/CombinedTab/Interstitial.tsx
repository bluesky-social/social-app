import {View} from 'react-native'
import {Trans} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {atoms as a, useTheme} from '#/alf'
import {AtmosphereDotsBackground} from '#/components/atmosphere/AtmosphereBackground'
import {Button} from '#/components/Button'
import * as Gallery from '#/components/Gallery'
import {ArrowRight_Stroke2_Corner0_Rounded as ArrowRightIcon} from '#/components/icons/Arrow'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {Text} from '#/components/Typography'

/** The full-bleed band an interstitial sits in, between feed rows. */
export function InterstitialFrame({
  testID,
  children,
}: {
  testID: string
  children: React.ReactNode
}) {
  const t = useTheme()

  return (
    <Gallery.Bleed>
      <View
        testID={testID}
        style={[
          a.py_lg,
          a.pt_xl,
          a.my_sm,
          a.border_y,
          t.atoms.border_contrast_low,
          t.atoms.bg_contrast_50,
        ]}>
        <AtmosphereDotsBackground />
        {children}
      </View>
    </Gallery.Bleed>
  )
}

export function InterstitialHeader({
  icon: Icon,
  title,
  viewAll,
}: {
  icon: React.ComponentType<SVGIconProps>
  title: string
  viewAll?: {label: string; testID: string; onPress: () => void}
}) {
  const t = useTheme()

  return (
    <View style={[a.flex_row, a.align_center, a.justify_between, a.gap_md]}>
      <View style={[a.flex_row, a.flex_1, a.align_center, a.gap_xs]}>
        <Icon size="sm" fill={t.palette.primary_500} />
        <Text
          accessibilityRole="header"
          style={[a.flex_shrink, a.text_sm, a.font_semi_bold, a.leading_snug]}>
          {title}
        </Text>
      </View>
      {viewAll ? (
        <Button
          testID={viewAll.testID}
          label={viewAll.label}
          onPress={viewAll.onPress}
          hitSlop={HITSLOP_10}
          style={[a.flex_row, a.align_center, a.gap_2xs]}>
          {({hovered}) => (
            <>
              <Text
                style={[
                  a.text_sm,
                  a.font_medium,
                  {color: t.palette.primary_500},
                  hovered && a.underline,
                ]}>
                <Trans>View all</Trans>
              </Text>
              <ArrowRightIcon size="xs" fill={t.palette.primary_500} />
            </>
          )}
        </Button>
      ) : undefined}
    </View>
  )
}
