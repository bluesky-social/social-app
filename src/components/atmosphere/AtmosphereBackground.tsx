import {useId} from 'react'
import {View} from 'react-native'
import Svg, {Defs, RadialGradient, Rect, Stop} from 'react-native-svg'

import {atoms as a, useTheme} from '#/alf'

/*
 * The Atmosphere's background treatment: soft color glows.
 * Drawn rather than an image so it fits any size and theme. Fills its parent
 * and is hidden from touches and screen readers.
 */

/** Isn't in the theme palette. */
const PURPLE = '#7C5CFF'

/**
 * Blue and purple glows from the top corners, fading into the background
 * below. The signature treatment, used behind dialog headers
 * and feed section headers. Its parent needs room at the top for the glows to
 * show.
 */
export function AtmosphereGlowBackground() {
  const t = useTheme()
  const isLight = t.name === 'light'

  return (
    <BackgroundSvg>
      <Glow
        color={t.palette.primary_500}
        opacity={isLight ? 0.3 : 0.5}
        cx="0%"
        cy="0%"
        r="50%"
      />
      <Glow
        color={PURPLE}
        opacity={isLight ? 0.3 : 0.45}
        cx="100%"
        cy="0%"
        r="50%"
      />
    </BackgroundSvg>
  )
}

function BackgroundSvg({children}: {children: React.ReactNode}) {
  return (
    <View
      style={[a.absolute, a.inset_0, a.pointer_events_none]}
      accessible={false}
      importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%">
        {children}
      </Svg>
    </View>
  )
}

/**
 * A radial glow of `color`, fading from `opacity` at its center to nothing.
 * Takes only `r`: web ignores react-native-svg's `rx` and `ry`, so using them
 * would make native and web draw different sizes.
 */
function Glow({
  color,
  opacity,
  cx,
  cy,
  r,
}: {
  color: string
  opacity: number
  cx: string
  cy: string
  r: string
}) {
  const id = useId()

  return (
    <>
      <Defs>
        <RadialGradient id={id} cx={cx} cy={cy} r={r}>
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </>
  )
}
