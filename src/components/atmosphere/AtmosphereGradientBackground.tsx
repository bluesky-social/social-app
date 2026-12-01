import {useId} from 'react'
import {View} from 'react-native'
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Mask,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg'

import {atoms as a, useTheme} from '#/alf'

/** Isn't in the theme palette. */
const PURPLE = '#7C5CFF'

/**
 * Blue and purple glows from the top corners over a dot grid, all fading into
 * the background below. The Atmosphere's signature treatment, used behind
 * dialog headers and feed section headers. Drawn rather than an image so it
 * fits any size and theme. Fills its parent, which needs room at the top for
 * the glows to show.
 */
export function AtmosphereGradientBackground({
  fadeDots = true,
}: {
  fadeDots?: boolean
}) {
  const t = useTheme()
  const id = useId()
  const isLight = t.name === 'light'
  const blueOpacity = isLight ? 0.3 : 0.5
  const purpleOpacity = isLight ? 0.3 : 0.45
  const dotColor = isLight
    ? t.palette.contrast_300
    : fadeDots
      ? t.palette.contrast_200
      : t.palette.contrast_400

  return (
    <View
      style={[a.absolute, a.inset_0, a.pointer_events_none]}
      accessible={false}
      importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={`${id}-blue`} cx="0%" cy="0%" rx="90%" ry="90%">
            <Stop
              offset="0"
              stopColor={t.palette.primary_500}
              stopOpacity={blueOpacity}
            />
            <Stop
              offset="1"
              stopColor={t.palette.primary_500}
              stopOpacity={0}
            />
          </RadialGradient>
          <RadialGradient
            id={`${id}-purple`}
            cx="100%"
            cy="0%"
            rx="70%"
            ry="80%">
            <Stop offset="0" stopColor={PURPLE} stopOpacity={purpleOpacity} />
            <Stop offset="1" stopColor={PURPLE} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#fff" stopOpacity={1} />
            <Stop offset="1" stopColor="#fff" stopOpacity={0} />
          </LinearGradient>
          <Mask id={`${id}-mask`}>
            <Rect width="100%" height="100%" fill={`url(#${id}-fade)`} />
          </Mask>
          <Pattern
            id={`${id}-dots`}
            patternUnits="userSpaceOnUse"
            width={16}
            height={16}>
            <Circle cx={8} cy={8} r={1} fill={dotColor} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id}-blue)`} />
        <Rect width="100%" height="100%" fill={`url(#${id}-purple)`} />
        <Rect
          width="100%"
          height="100%"
          fill={`url(#${id}-dots)`}
          mask={fadeDots ? `url(#${id}-mask)` : undefined}
        />
      </Svg>
    </View>
  )
}
