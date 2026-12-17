import {View} from 'react-native'

import {atoms as a, type Theme, useTheme} from '#/alf'

/** How much a card's background is tinted toward `bg_contrast_25`. */
const BACKGROUND_OPACITY: Record<Theme['name'], number> = {
  light: 0.8,
  dark: 0.6,
  dim: 0.8,
}

/**
 * Tints a card's theme background (`bg`) toward `bg_contrast_25`. Render it
 * first in the card, so the content sits over it.
 */
export function CardBackgroundTint() {
  const t = useTheme()

  return (
    <View
      pointerEvents="none"
      style={[
        a.absolute,
        a.inset_0,
        t.atoms.bg_contrast_25,
        {opacity: BACKGROUND_OPACITY[t.name]},
      ]}
    />
  )
}
