import {View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {Button} from '#/components/Button'
import * as Gallery from '#/components/Gallery'
import {ArrowRight_Stroke2_Corner0_Rounded as ArrowRightIcon} from '#/components/icons/Arrow'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {Text} from '#/components/Typography'

const PILL_HEIGHT = 32

/**
 * The full-bleed band an interstitial sits in, between feed rows. Its title
 * sits in a pill centered on the band's top border.
 */
export function InterstitialFrame({
  testID,
  icon: Icon,
  title,
  children,
}: {
  testID: string
  icon: React.ComponentType<SVGIconProps>
  title: string
  children: React.ReactNode
}) {
  const t = useTheme()

  return (
    <Gallery.Bleed>
      <View testID={testID} style={[a.my_sm]}>
        {/*
         * The band starts halfway down the pill rather than the pill
         * overflowing above it, since Android may clip overflowing children.
         */}
        <View
          style={[
            a.absolute,
            a.left_0,
            a.right_0,
            a.bottom_0,
            a.border_y,
            t.atoms.bg_contrast_25,
            t.atoms.border_contrast_low,
            {top: PILL_HEIGHT / 2},
          ]}
        />
        <View style={[a.align_center, a.px_lg]}>
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.gap_xs,
              a.px_md,
              a.rounded_full,
              a.border,
              t.atoms.bg_contrast_25,
              t.atoms.border_contrast_low,
              {height: PILL_HEIGHT, maxWidth: '100%'},
            ]}>
            <Icon size="sm" fill={t.palette.primary_500} />
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              style={[
                a.flex_shrink,
                a.text_sm,
                a.font_semi_bold,
                a.leading_snug,
              ]}>
              {title}
            </Text>
          </View>
        </View>
        <View style={[a.pt_md, a.pb_lg]}>{children}</View>
      </View>
    </Gallery.Bleed>
  )
}

/**
 * The last card in an interstitial's carousel, linking to everything in that
 * section. `preview` sits above the title, e.g. a grid of logos.
 */
export function InterstitialViewMoreCard({
  testID,
  label,
  title,
  description,
  preview,
  onPress,
  focusProps,
}: {
  testID: string
  label: string
  title: string
  description?: string
  preview?: React.ReactNode
  onPress: () => void
  focusProps: Gallery.ItemFocusProps
}) {
  const t = useTheme()

  return (
    <Button
      testID={testID}
      label={label}
      onPress={onPress}
      ref={focusProps.focusRef}
      tabIndex={focusProps.tabIndex}
      onFocus={focusProps.onFocus}
      // Stretch, overriding the Button's centering, to fill the slide height.
      style={[a.flex_grow, a.w_full, a.align_stretch]}>
      {({hovered}) => (
        <View
          style={[
            a.flex_grow,
            a.w_full,
            a.align_center,
            a.justify_center,
            a.gap_md,
            a.p_lg,
            a.border,
            t.atoms.bg,
            hovered
              ? t.atoms.border_contrast_medium
              : t.atoms.border_contrast_low,
            {borderRadius: 24},
          ]}>
          {preview}
          <View style={[a.align_center, a.gap_xs]}>
            <Text
              style={[a.text_lg, a.font_bold, a.leading_snug, a.text_center]}>
              {title}
            </Text>
            {description ? (
              <Text
                style={[
                  a.text_sm,
                  a.leading_snug,
                  a.text_center,
                  t.atoms.text_contrast_medium,
                ]}>
                {description}
              </Text>
            ) : undefined}
          </View>
          <View
            style={[
              a.align_center,
              a.justify_center,
              a.rounded_full,
              {
                width: 44,
                height: 44,
                backgroundColor: hovered
                  ? t.palette.primary_600
                  : t.palette.primary_500,
              },
            ]}>
            <ArrowRightIcon size="md" fill={t.palette.white} />
          </View>
        </View>
      )}
    </Button>
  )
}
