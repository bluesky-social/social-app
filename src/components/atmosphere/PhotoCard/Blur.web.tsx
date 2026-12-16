import {View} from 'react-native'
import {useReducedMotion} from 'react-native-reanimated'
import {Image} from 'expo-image'
import {useMediaQuery} from 'react-responsive'

import {atoms as a, web} from '#/alf'
import {HOVER_TRANSITION} from './hover'

/** How far the blurred copy extends past the card, so its edges stay opaque. */
const BLEED = 20

/**
 * A blurred copy of the cover, faded in toward the bottom. Blurring a static
 * copy with `filter` lets the browser rasterize it once, where a
 * `backdrop-filter` is recomputed as the card scrolls. On hover, the fade
 * stretches upward with the card's gradient.
 */
export function PhotoCardBlur({
  uri,
  enabled,
  scale,
}: {
  uri: string
  enabled: boolean
  /** How tall the fade is, relative to the card, e.g. bigger on hover. */
  scale: number
}) {
  const reducedMotion = useReducedMotion()
  const reduceTransparency = useMediaQuery({
    query: '(prefers-reduced-transparency: reduce)',
  })
  if (!enabled || reduceTransparency) return null

  return (
    <View
      testID="photoCardBlur"
      pointerEvents="none"
      style={[
        a.absolute,
        a.inset_0,
        a.overflow_hidden,
        web({
          maskImage:
            'linear-gradient(transparent 62%, rgba(0,0,0,0.15) 72%, rgba(0,0,0,0.65) 85%, black)',
          // Taller than the card on hover, so the fade starts higher.
          maskSize: `100% ${scale * 100}%`,
          maskPosition: 'bottom',
          maskRepeat: 'no-repeat',
          ...(!reducedMotion && {
            transitionProperty: 'mask-size',
            ...HOVER_TRANSITION,
          }),
        }),
      ]}>
      <Image
        source={{uri}}
        contentFit="cover"
        blurRadius={10}
        accessibilityIgnoresInvertColors
        style={[a.absolute, {inset: -BLEED}]}
      />
    </View>
  )
}
