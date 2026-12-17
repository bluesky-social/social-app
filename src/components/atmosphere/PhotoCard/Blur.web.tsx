import {View} from 'react-native'
import {Image} from 'expo-image'
import {useMediaQuery} from 'react-responsive'

import {atoms as a, web} from '#/alf'

/** How far the blurred copy extends past the card, so its edges stay opaque. */
const BLEED = 20

/**
 * A blurred copy of the cover, faded in toward the bottom. Blurring a static
 * copy with `filter` lets the browser rasterize it once, where a
 * `backdrop-filter` is recomputed as the card scrolls.
 */
export function PhotoCardBlur({uri, enabled}: {uri: string; enabled: boolean}) {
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
            'linear-gradient(transparent 35%, rgba(0,0,0,0.15) 50%, rgba(0,0,0,0.65) 70%, black)',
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
