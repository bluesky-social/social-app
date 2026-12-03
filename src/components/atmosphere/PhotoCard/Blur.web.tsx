import {View} from 'react-native'
import {useMediaQuery} from 'react-responsive'

import {atoms as a, web} from '#/alf'

/** Unsupported backdrop filters simply leave the gradient-only fallback. */
export function PhotoCardBlur({enabled}: {uri: string; enabled: boolean}) {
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
        web({
          backdropFilter: 'blur(10px)',
          maskImage:
            'linear-gradient(transparent 35%, rgba(0,0,0,0.15) 50%, rgba(0,0,0,0.65) 70%, black)',
        }),
      ]}
    />
  )
}
