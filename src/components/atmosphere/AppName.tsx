import {PixelRatio, View} from 'react-native'

import {atoms as a, useAlf, useTheme} from '#/alf'
import {useNativeFontScale} from '#/alf/util/dimensions'
import {
  type AtmosphereProvider,
  getAtmosphereProvider,
} from '#/components/atmosphere/providers'
import {sizes} from '#/components/icons/common'
import {Text} from '#/components/Typography'

/** Centers the app marks on text_sm's cap height rather than its baseline. */
const INLINE_ICON_OFFSET = 1.5

/**
 * The app a card's content comes from, at the end of its action row. Taps pass
 * through to the card's link underneath.
 */
export function ActionRowAppName({
  providerId,
  color,
}: {
  providerId?: string
  /** Defaults to the surrounding metadata's text color. */
  color?: string
}) {
  const provider = getAtmosphereProvider(providerId)
  if (!provider) return null

  return (
    <View pointerEvents="none">
      <AppName app={provider} color={color}>
        {provider.name}
      </AppName>
    </View>
  )
}

/** An Atmosphere app's mark and name, inline in a line of metadata. */
export function AppName({
  app,
  color,
  size = 'sm',
  allowFontScaling = true,
  children,
}: {
  app: AtmosphereProvider
  /** Defaults to the surrounding metadata's text color. */
  color?: string
  /**
   * Must match the surrounding text, since `Text` applies its own default
   * size rather than inheriting.
   */
  size?: 'xs' | 'sm'
  /** Whether the name and icon follow app and system font scaling. */
  allowFontScaling?: boolean
  children: React.ReactNode
}) {
  const t = useTheme()
  const textColor = color ?? t.atoms.text_contrast_medium.color
  const {fonts} = useAlf()
  const nativeFontScale = useNativeFontScale()
  const textSize = size === 'xs' ? a.text_xs : a.text_sm
  /** The icon and its offset are tuned for text_sm. */
  const sizeRatio = textSize.fontSize / a.text_sm.fontSize
  const scaleMultiplier =
    (allowFontScaling ? fonts.scaleMultiplier * nativeFontScale : 1) * sizeRatio
  /** Inline views do not inherit the surrounding text's font scaling. */
  const iconSize = PixelRatio.roundToNearestPixel(sizes.xs * scaleMultiplier)

  return (
    <Text
      allowFontScaling={allowFontScaling}
      style={[textSize, a.font_semi_bold, {color: textColor}]}>
      <app.Icon
        width={iconSize}
        fill={textColor}
        style={{
          transform: [{translateY: INLINE_ICON_OFFSET * scaleMultiplier}],
        }}
      />
      {/* Keep the icon and name on the same line. */}
      {'\u00a0'}
      {children}
    </Text>
  )
}
