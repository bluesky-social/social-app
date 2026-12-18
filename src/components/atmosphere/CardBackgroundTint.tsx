import {View} from 'react-native'

import {atoms as a, type Theme, useTheme} from '#/alf'

/**
 * How much a card's background is tinted toward `bg_contrast_25`. Light mode
 * cards stay on the plain `bg`.
 */
const BACKGROUND_OPACITY: Record<Exclude<Theme['name'], 'light'>, number> = {
  dark: 0.6,
  dim: 0.8,
}

/**
 * Roughly the color a tinted card ends up, for rings that should blend into
 * it, like those around overlapping avatars.
 */
export function useCardBackgroundColor() {
  const t = useTheme()
  return t.name === 'light'
    ? t.atoms.bg.backgroundColor
    : t.atoms.bg_contrast_25.backgroundColor
}

/**
 * Tints a card's theme background (`bg`) toward `bg_contrast_25`, except in
 * light mode. Render it first in the card, so the content sits over it.
 */
export function CardBackgroundTint() {
  const t = useTheme()

  if (t.name === 'light') return null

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
