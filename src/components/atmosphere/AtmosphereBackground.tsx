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

/*
 * The Atmosphere's background treatments: soft color glows over a dot grid.
 * Drawn rather than images so they fit any size and theme. Each fills its
 * parent and is hidden from touches and screen readers.
 */

/** Isn't in the theme palette. */
const PURPLE = '#7C5CFF'
/** Distance between dots in the grid. */
const DOT_SPACING = 16

/**
 * Blue and purple glows from the top corners over a dot grid, all fading into
 * the background below. The signature treatment, used behind dialog headers
 * and feed section headers. Its parent needs room at the top for the glows to
 * show.
 */
export function AtmosphereGlowBackground({
  fadeDots = true,
}: {
  fadeDots?: boolean
}) {
  const t = useTheme()
  const isLight = t.name === 'light'

  return (
    <BackgroundSvg>
      <Glow
        color={t.palette.primary_500}
        opacity={isLight ? 0.3 : 0.5}
        cx="0%"
        cy="0%"
        rx="90%"
        ry="90%"
      />
      <Glow
        color={PURPLE}
        opacity={isLight ? 0.3 : 0.45}
        cx="100%"
        cy="0%"
        rx="70%"
        ry="80%"
      />
      <Dots fade={fadeDots ? 'down' : undefined} />
    </BackgroundSvg>
  )
}

/**
 * `AtmosphereGlowBackground` turned on its side, for highlighting a container:
 * a single blue glow from the left edge over the dot grid, both fading out
 * toward the right. The `full` variant moves the glow a third of the way in
 * and spreads it across the whole container.
 */
export function AtmosphereSideGlowBackground({
  variant = 'default',
}: {
  variant?: 'default' | 'full'
}) {
  const t = useTheme()
  const full = variant === 'full'

  return (
    <BackgroundSvg>
      <Glow
        color={t.palette.primary_500}
        opacity={t.name === 'light' ? 0.3 : 0.5}
        cx={full ? '33%' : '0%'}
        cy="50%"
        {...(full ? {r: '64%'} : {rx: '90%', ry: '90%'})}
      />
      <Dots fade="right" />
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
 * Web ignores `rx` and `ry` and only reads `r`, which native also falls back
 * to, so `r` is the radius both platforms agree on.
 */
function Glow({
  color,
  opacity,
  cx,
  cy,
  r,
  rx,
  ry,
}: {
  color: string
  opacity: number
  cx: string
  cy: string
  r?: string
  rx?: string
  ry?: string
}) {
  const id = useId()

  return (
    <>
      <Defs>
        <RadialGradient id={id} cx={cx} cy={cy} r={r} rx={rx} ry={ry}>
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </>
  )
}

/** The dot grid, optionally fading out toward the bottom or right edge. */
function Dots({fade}: {fade?: 'down' | 'right'}) {
  const t = useTheme()
  const id = useId()

  return (
    <>
      <Defs>
        <Pattern
          id={`${id}-dots`}
          patternUnits="userSpaceOnUse"
          width={DOT_SPACING}
          height={DOT_SPACING}>
          <Circle
            cx={DOT_SPACING / 2}
            cy={DOT_SPACING / 2}
            r={1}
            fill={
              t.name === 'light'
                ? t.palette.contrast_300
                : t.palette.contrast_200
            }
          />
        </Pattern>
        {fade && (
          <>
            <LinearGradient
              id={`${id}-fade`}
              x1="0"
              y1="0"
              x2={fade === 'right' ? '1' : '0'}
              y2={fade === 'down' ? '1' : '0'}>
              <Stop offset="0" stopColor="#fff" stopOpacity={1} />
              <Stop offset="1" stopColor="#fff" stopOpacity={0} />
            </LinearGradient>
            <Mask id={`${id}-mask`}>
              <Rect width="100%" height="100%" fill={`url(#${id}-fade)`} />
            </Mask>
          </>
        )}
      </Defs>
      <Rect
        width="100%"
        height="100%"
        fill={`url(#${id}-dots)`}
        mask={fade ? `url(#${id}-mask)` : undefined}
      />
    </>
  )
}
