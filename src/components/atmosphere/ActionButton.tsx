import {createContext, useContext} from 'react'
import {
  type StyleProp,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native'
import {useReducedMotion} from 'react-native-reanimated'

import {atoms as a, type Theme, useTheme, utils, web} from '#/alf'
import {FacePile as BaseFacePile} from '#/components/atmosphere/FacePile'
import {Button, type ButtonProps} from '#/components/Button'
import {type Props as SVGIconProps, sizes} from '#/components/icons/common'
import {Text as TypographyText} from '#/components/Typography'
import {type app} from '#/lexicons'

/*
 * The filled pills in a card's action row: like, share and the card menu.
 * Compose a `Root` with an `Icon`, plus a `Text` label, or a `Count` and
 * `FacePile` when there are any. Spacing comes from the parts present, so an
 * icon alone is a circle and a count widens it into a pill.
 *
 * A card is one big link, and pressables can't nest in it (on web, a link is
 * an anchor). So a `RowSpacer` holds the row's place at the bottom of the
 * link, and the `Row` is the link's sibling, laid over the spacer. Give both
 * the same padding so they line up.
 */

const SIZE = 30
const ICON_SIZE = 'sm'
/** Centers an icon-only pill's icon; the other parts adjust from here. */
const PADDING_X = (SIZE - sizes[ICON_SIZE]) / 2
const HIT_SLOP = 8

/**
 * Pill colors per theme. Darker themes need lighter shades for the pills to
 * stand out from the card, and for liked text to stand out from its pill.
 * `HoverTooltip`'s `subtle` surface matches the not-liked hover.
 */
const PILL_COLORS: Record<
  Theme['name'],
  Record<
    'rest' | 'hover' | 'activeRest' | 'activeHover' | 'activeText',
    keyof Theme['palette']
  >
> = {
  light: {
    rest: 'contrast_50',
    hover: 'contrast_100',
    activeRest: 'primary_50',
    activeHover: 'primary_100',
    activeText: 'primary_700',
  },
  dark: {
    rest: 'contrast_100',
    hover: 'contrast_200',
    activeRest: 'primary_100',
    activeHover: 'primary_200',
    activeText: 'primary_800',
  },
  dim: {
    rest: 'contrast_100',
    hover: 'contrast_200',
    activeRest: 'primary_200',
    activeHover: 'primary_300',
    activeText: 'primary_900',
  },
}

const FACE_SIZE = 22

/**
 * Holds the action row's place as the last thing in a card's link. Takes the
 * same padding as the `Row` laid over it.
 */
export function RowSpacer({style}: {style?: StyleProp<ViewStyle>}) {
  return (
    <View style={style}>
      <View style={{height: SIZE}} />
    </View>
  )
}

/**
 * A card's actions, laid over its `RowSpacer` at the bottom of the card. Taps
 * between the buttons fall through to the card's link.
 */
export function Row({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>
  children: React.ReactNode
}) {
  return (
    <View
      /*
       * The prop, not the atom: react-native-web only polyfills box-none for
       * the prop, and an inline box-none style is invalid CSS.
       */
      pointerEvents="box-none"
      style={[
        a.absolute,
        a.bottom_0,
        a.left_0,
        a.right_0,
        a.flex_row,
        a.align_center,
        a.gap_sm,
        style,
      ]}>
      {children}
    </View>
  )
}

type Variant = 'filled' | 'ghost'

type ContextValue = {
  color: string
  backgroundColor: string
  /** Hovered, focused or pressed. */
  hovered: boolean
}

const Context = createContext<ContextValue | null>(null)
Context.displayName = 'ActionButtonContext'

function useActionButtonContext() {
  const context = useContext(Context)
  if (!context) {
    throw new Error('ActionButton parts must be rendered inside a Root')
  }
  return context
}

/**
 * The pill, pressable when given `onPress`. Without it, it's a read-only
 * summary announced by `label`. Takes `Button` props, so a `Menu.Trigger`'s
 * props can be spread onto it.
 */
export function Root({
  ref,
  variant = 'filled',
  active = false,
  hitSlop = HIT_SLOP,
  colors,
  style,
  children,
  ...rest
}: Omit<
  ButtonProps,
  | 'children'
  | 'variant'
  | 'color'
  | 'size'
  | 'shape'
  | 'hoverStyle'
  | 'PressableComponent'
> & {
  ref?: React.Ref<React.ComponentRef<typeof View>>
  /** `ghost` is transparent until hovered, focused or pressed. */
  variant?: Variant
  /** The viewer has done the action, e.g. liked. */
  active?: boolean
  /** Replaces the theme's colors, e.g. with a publication's own. */
  colors?: PillColors
  children: React.ReactNode
}) {
  if (!rest.onPress) {
    return (
      <View
        testID={rest.testID}
        accessible
        accessibilityLabel={rest.label}
        accessibilityHint=""
        style={style}>
        <Pill variant={variant} active={active} hovered={false} colors={colors}>
          {children}
        </Pill>
      </View>
    )
  }

  return (
    <Button ref={ref} hitSlop={hitSlop} style={style} {...rest}>
      {({interacting}) => (
        <Pill
          variant={variant}
          active={active}
          hovered={interacting}
          colors={colors}>
          {children}
        </Pill>
      )}
    </Button>
  )
}

/** A pill's own label and fill, which darken a little on hover. */
type PillColors = {color: string; backgroundColor: string}

function Pill({
  variant,
  active,
  hovered,
  colors: customColors,
  children,
}: {
  variant: Variant
  active: boolean
  hovered: boolean
  colors?: PillColors
  children: React.ReactNode
}) {
  const t = useTheme()
  const reducedMotion = useReducedMotion()

  const colors = PILL_COLORS[t.name]
  let color = active
    ? t.palette[colors.activeText]
    : hovered
      ? t.atoms.text.color
      : t.atoms.text_contrast_medium.color
  const restBackground = t.palette[active ? colors.activeRest : colors.rest]
  const hoverBackground = t.palette[active ? colors.activeHover : colors.hover]
  let backgroundColor: string
  if (customColors) {
    color = customColors.color
    backgroundColor = hovered
      ? utils.alpha(customColors.backgroundColor, 0.85)
      : customColors.backgroundColor
  } else if (variant === 'ghost') {
    // A ghost's hover shows the filled pill's resting color.
    backgroundColor = hovered ? restBackground : 'transparent'
  } else {
    backgroundColor = hovered ? hoverBackground : restBackground
  }

  return (
    <Context.Provider value={{color, backgroundColor, hovered}}>
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.justify_center,
          a.rounded_full,
          {
            height: SIZE,
            minWidth: SIZE,
            paddingHorizontal: PADDING_X,
            backgroundColor,
          },
          !reducedMotion &&
            web([a.transition_color, a.transition_timing_default]),
        ]}>
        {children}
      </View>
    </Context.Provider>
  )
}

/**
 * The action's icon, in the pill's color. `motion` is web-only and left out
 * when the user prefers reduced motion.
 */
export function Icon({
  icon: IconComponent,
  motion,
}: {
  icon: React.ComponentType<SVGIconProps>
  motion?: {rest?: StyleProp<ViewStyle>; hovered?: StyleProp<ViewStyle>}
}) {
  const {color, hovered} = useActionButtonContext()
  const reducedMotion = useReducedMotion()

  return (
    <View
      style={
        motion && !reducedMotion
          ? web([motion.rest, hovered && motion.hovered])
          : undefined
      }>
      <IconComponent size={ICON_SIZE} fill={color} />
    </View>
  )
}

/** A label after the icon, e.g. "Subscribe". */
export function Text({
  children,
  style,
}: {
  children: React.ReactNode
  style?: StyleProp<TextStyle>
}) {
  const {color} = useActionButtonContext()

  return (
    <TypographyText
      style={[
        a.ml_xs,
        a.text_sm,
        a.font_medium,
        // Labeled pills end a little wider than an icon alone.
        {marginRight: 3, color},
        style,
      ]}>
      {children}
    </TypographyText>
  )
}

/** A formatted count after the icon. */
export function Count({children}: {children: string}) {
  return <Text style={{fontVariant: ['tabular-nums']}}>{children}</Text>
}

/**
 * The faces of people the viewer knows who did the action, sized and ringed
 * for the pill. See `#/components/atmosphere/FacePile`.
 */
export function FacePile({
  profiles,
  count,
}: {
  profiles: app.bsky.actor.defs.ProfileViewBasic[]
  /** Everyone the pile stands for, e.g. a view's `knownLikerCount`. */
  count?: number
}) {
  const {backgroundColor} = useActionButtonContext()
  return (
    <BaseFacePile
      profiles={profiles}
      count={count}
      size={FACE_SIZE}
      borderColor={backgroundColor}
      // 8 from a count (which ends in 3), and a tighter end than an icon.
      style={{marginLeft: 5, marginRight: -2}}
    />
  )
}
