import {type StyleProp, View, type ViewStyle} from 'react-native'
import {useReducedMotion} from 'react-native-reanimated'
import {useLingui} from '@lingui/react/macro'

import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, useTheme, web} from '#/alf'
import {AvatarStack} from '#/components/AvatarStack'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

/** Matches the card menu's tiny round button. */
const PILL_SIZE = 30

/** Hit area beyond the pill, matching the card menu's button. */
export const ACTION_PILL_HIT_SLOP = 8

const FACE_SIZE = 20
const FACE_OVERLAP = 6
/** Ring around each face, in the pill's color, separating overlapping faces. */
const FACE_RING = 2
const MAX_FACES = 3

/**
 * The filled pill behind a card action: an icon, plus a count and faces when
 * there are any. Icon-only, it's a circle the size of the card menu's button.
 */
export function ActionPill({
  icon: Icon,
  count,
  profiles = [],
  active = false,
  hovered = false,
  iconStyle,
}: {
  icon: React.ComponentType<SVGIconProps>
  /** Formatted, or undefined to show the icon alone. */
  count?: string
  /** People the viewer knows who did the action, shown after the count. */
  profiles?: app.bsky.actor.defs.ProfileViewBasic[]
  /** The viewer has done the action, e.g. liked. */
  active?: boolean
  /** Hovered, focused or pressed. */
  hovered?: boolean
  /** Web-only hover motion for the icon. */
  iconStyle?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  const reducedMotion = useReducedMotion()
  const hasFaces = profiles.length > 0

  let color: string
  let backgroundColor: string
  if (active) {
    color = t.palette.primary_700
    backgroundColor = hovered ? t.palette.primary_100 : t.palette.primary_50
  } else {
    color = hovered ? t.atoms.text.color : t.atoms.text_contrast_medium.color
    backgroundColor = hovered
      ? t.atoms.bg_contrast_100.backgroundColor
      : t.atoms.bg_contrast_50.backgroundColor
  }

  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.justify_center,
        a.rounded_full,
        {height: PILL_SIZE, backgroundColor},
        count || hasFaces
          ? {paddingLeft: 8, paddingRight: hasFaces ? 5 : 10}
          : {width: PILL_SIZE},
        !reducedMotion &&
          web([a.transition_color, a.transition_timing_default]),
      ]}>
      <View style={!reducedMotion && iconStyle}>
        <Icon size="sm" fill={color} />
      </View>
      {count && (
        <Text
          style={[
            a.ml_xs,
            a.text_sm,
            a.font_medium,
            {color, fontVariant: ['tabular-nums']},
          ]}>
          {count}
        </Text>
      )}
      {hasFaces && (
        <View style={[a.pl_sm]}>
          <Faces profiles={profiles} ringColor={backgroundColor} />
        </View>
      )}
    </View>
  )
}

/**
 * Up to three faces. With more, two faces and a "+n" circle for the rest.
 * Decorative: the pill's button carries the label.
 */
function Faces({
  profiles,
  ringColor,
}: {
  profiles: app.bsky.actor.defs.ProfileViewBasic[]
  ringColor: string
}) {
  const t = useTheme()
  const {i18n} = useLingui()
  const overflow = profiles.length > MAX_FACES
  const shown = profiles.slice(0, overflow ? MAX_FACES - 1 : MAX_FACES)

  return (
    <View
      style={[a.flex_row, a.align_center]}
      accessible={false}
      pointerEvents="none">
      <View style={a.z_10}>
        <AvatarStack
          profiles={shown}
          size={FACE_SIZE}
          overlap={FACE_OVERLAP}
          borderWidth={FACE_RING}
          backgroundColor={ringColor}
        />
      </View>
      {overflow && (
        <View
          style={[
            a.align_center,
            a.justify_center,
            a.rounded_full,
            t.atoms.bg_contrast_100,
            {
              width: FACE_SIZE,
              height: FACE_SIZE,
              marginLeft: -FACE_OVERLAP,
              borderWidth: FACE_RING,
              borderColor: ringColor,
            },
          ]}>
          <Text
            style={[
              a.font_bold,
              t.atoms.text_contrast_medium,
              {fontSize: 8.5, lineHeight: 10},
            ]}>
            +{formatCount(i18n, profiles.length - shown.length)}
          </Text>
        </View>
      )}
    </View>
  )
}
