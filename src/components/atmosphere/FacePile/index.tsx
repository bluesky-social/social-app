import {type StyleProp, View, type ViewStyle} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, useTheme} from '#/alf'
import {AvatarStack} from '#/components/AvatarStack'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

const MAX_FACES = 3
/** Ring around each face, in `borderColor`, separating overlapping faces. */
const RING = 1

/**
 * Up to three faces of people the viewer knows, each over the one before.
 * With more, two faces and a "+n" circle for the rest, on top. Decorative:
 * label whatever it sits in. Renders nothing without profiles.
 *
 * ```tsx
 * <FacePile
 *   profiles={knownFollowers.followers}
 *   count={knownFollowers.count}
 *   size={24}
 *   borderColor={t.atoms.bg_contrast_25.backgroundColor}
 * />
 * ```
 */
export function FacePile({
  profiles,
  count = 0,
  size = 24,
  borderColor,
  style,
}: {
  profiles: app.bsky.actor.defs.ProfileViewBasic[]
  /**
   * Everyone the pile stands for, when `profiles` is only a sample of them,
   * e.g. a view's `knownLikerCount`. Never less than `profiles.length`.
   */
  count?: number
  /** Each face's diameter, including its ring. */
  size?: number
  /**
   * Rings each face. Match whatever the pile sits on; defaults to the theme's
   * background.
   */
  borderColor?: string
  style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  const {i18n} = useLingui()

  if (!profiles.length) return null

  const total = Math.max(count, profiles.length)
  const overflow = total > MAX_FACES
  const shown = profiles.slice(0, overflow ? MAX_FACES - 1 : MAX_FACES)
  const overlap = size / 3
  const fontSize = size * 0.4
  const ringColor = borderColor ?? t.atoms.bg.backgroundColor

  return (
    <View
      style={[a.flex_row, a.align_center, style]}
      accessible={false}
      pointerEvents="none">
      <AvatarStack
        profiles={shown}
        size={size}
        overlap={overlap}
        borderWidth={RING}
        backgroundColor={ringColor}
        lastOnTop
      />
      {overflow && (
        <View
          style={[
            a.align_center,
            a.justify_center,
            a.rounded_full,
            t.atoms.bg_contrast_200,
            {
              // Stretches into an oval for wider counts, e.g. "+55".
              minWidth: size,
              height: size,
              paddingLeft: 3,
              paddingRight: 5,
              marginLeft: -overlap,
              // The stack's faces are z-indexed without isolation, so outrank them.
              zIndex: MAX_FACES,
              borderWidth: RING,
              borderColor: ringColor,
            },
          ]}>
          <Text
            style={[
              a.font_bold,
              t.atoms.text_contrast_high,
              {fontSize, lineHeight: fontSize * 1.2},
            ]}>
            +{formatCount(i18n, total - shown.length)}
          </Text>
        </View>
      )}
    </View>
  )
}
