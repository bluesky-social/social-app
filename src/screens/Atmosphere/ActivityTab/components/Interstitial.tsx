import {View} from 'react-native'

import {Eyebrow} from '#/screens/Atmosphere/ActivityTab/components/Eyebrow'
import {HEADER_GAP} from '#/screens/Atmosphere/ActivityTab/const'
import {atoms as a, useTheme} from '#/alf'
import {Button} from '#/components/Button'
import * as Gallery from '#/components/Gallery'
import {ArrowRight_Stroke2_Corner0_Rounded as ArrowRightIcon} from '#/components/icons/Arrow'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {Text} from '#/components/Typography'

/**
 * An interstitial between feed rows: an eyebrow like a mixed-in
 * recommendation's, with its own icon, then its content. Spaced like the
 * feed's other rows.
 */
export function InterstitialFrame({
  testID,
  icon,
  title,
  subtitle,
  children,
}: {
  testID: string
  icon: React.ComponentType<SVGIconProps>
  title: string
  /** Under the title, describing what's in it. */
  subtitle?: string
  children: React.ReactNode
}) {
  return (
    <Gallery.Bleed>
      <View testID={testID} style={[a.py_md, {gap: HEADER_GAP}]}>
        <View style={[a.px_lg]}>
          <Eyebrow
            icon={icon}
            titleText={title}
            subtitleText={subtitle}
            heading
          />
        </View>
        {children}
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
  preview,
  onPress,
  focusProps,
}: {
  testID: string
  label: string
  title: string
  preview?: React.ReactNode
  onPress: () => void
  focusProps: Gallery.ItemFocusProps
}) {
  const t = useTheme()
  const cursorStyle = Gallery.useItemCursorStyle()

  return (
    <Button
      testID={testID}
      label={label}
      onPress={onPress}
      ref={focusProps.focusRef}
      tabIndex={focusProps.tabIndex}
      onFocus={focusProps.onFocus}
      // Stretch, overriding the Button's centering, to fill the slide height.
      style={[a.flex_grow, a.w_full, a.align_stretch, cursorStyle]}>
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
          <Text style={[a.text_lg, a.font_bold, a.leading_snug, a.text_center]}>
            {title}
          </Text>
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
