import {useContext, useImperativeHandle, useState} from 'react'
import {type TextStyle} from 'react-native'
import {nativeNanoSymbol} from 'react-native-nano-icons/symbols'
import {
  Box,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuPopup,
  HorizontalDivider,
  Host,
  Icon,
  Image,
  RNHostView,
  SelectableDropdownMenuItem,
  Spacer,
  Text,
  type TextProps,
} from '@expo/ui/jetpack-compose'
import {
  defaultMinSize,
  matchParentSize,
  offset,
  onSizeChanged,
  padding,
  size,
  testID as testIDModifier,
} from '@expo/ui/jetpack-compose/modifiers'

import {atoms as a, useAlf, useTheme} from '#/alf'
import {useMaterialTheme} from '#/alf/material'
import {normalizeTextStyles} from '#/alf/typography'
import {Check_Stroke3_Corner0_Rounded as Check} from '#/components/icons/Check'
import {type NanoGlyphName} from '#/components/icons/glyphMaps'
import {
  ItemPositionContext,
  useNativeMenuContext,
} from '#/components/InlineMenu/context'
import {
  type NativeItemProps,
  type NativeRootProps,
  type NativeSectionProps,
} from '#/components/InlineMenu/types'

/**
 * Edge-to-edge popups that clip drop the status bar offset, so a menu near
 * the bottom of the screen detaches from its trigger.
 */
const POPUP_PROPERTIES = {clippingEnabled: false}

/**
 * The VectorDrawable that nano-icons builds for a glyph's SVG.
 */
function drawable(glyph: NanoGlyphName | undefined) {
  const symbol = glyph ? nativeNanoSymbol(glyph) : undefined
  return symbol?.type === 'image' ? symbol.source : undefined
}

const CHECK = drawable(Check.glyph)

/**
 * A bit under `MenuDefaults.LeadingIconSize` (20dp), to balance with our
 * labels. Material still gives the icon a 24dp slot, so labels don't move.
 */
const ICON_SIZE = 18

/** Our `sm` icon size, so the check sits lighter than the item icons. */
const CHECK_SIZE = 16

/**
 * Centres the check in an icon-sized slot, so radio items' text lines up
 * with icon items' text.
 */
const CHECK_INSET = (ICON_SIZE - CHECK_SIZE) / 2

/** Keeps menus of short items from looking cramped. */
const MIN_WIDTH = 200

/**
 * Space between the menu and its trigger. It pads the popup on both ends, so
 * the gap is on the trigger's side whether the menu opens below or above.
 */
const ANCHOR_GAP = 4

/**
 * The font, size and weight our `Text` would use for these styles, including
 * the user's font family and scale settings, for a Compose `Text`.
 */
function useComposeTextStyle(styles: TextStyle[]) {
  const {fonts, flags} = useAlf()
  const style = normalizeTextStyles(styles, {
    fontScale: fonts.scaleMultiplier,
    fontFamily: fonts.family,
    flags,
  })
  return {
    fontSize: style.fontSize,
    fontFamily: style.fontFamily,
    fontWeight: style.fontWeight as NonNullable<
      TextProps['style']
    >['fontWeight'],
  }
}

/**
 * Anchors a Material 3 Expressive menu to the trigger, which opens it through
 * `control.open()` like it would open the bottom sheet. The menu is one group,
 * with its sections divided inside it.
 */
export function NativeRoot({
  control,
  trigger,
  align,
  children,
}: NativeRootProps) {
  const materialTheme = useMaterialTheme()
  const [expanded, setExpanded] = useState(false)
  const [triggerWidth, setTriggerWidth] = useState(0)
  const [menuWidth, setMenuWidth] = useState(0)
  const centered = align === 'center'
  /*
   * Compose only lines a menu up with the start of its anchor (or its end,
   * when there's no room), so a centred menu moves its anchor instead. The
   * menu's width is only known once it first opens, so that first open
   * starts at the trigger's start and moves into place.
   */
  const anchorShift = centered && menuWidth ? (triggerWidth - menuWidth) / 2 : 0

  useImperativeHandle(
    control.ref,
    () => ({
      open() {
        setExpanded(true)
      },
      close(cb) {
        setExpanded(false)
        cb?.()
      },
    }),
    [],
  )

  return (
    <Host matchContents {...materialTheme}>
      <Box>
        <RNHostView matchContents>{trigger}</RNHostView>
        {/* The menu's anchor, which is the box around it. */}
        <Box
          modifiers={[
            matchParentSize(),
            ...(centered
              ? [
                  onSizeChanged(({width}) => setTriggerWidth(width)),
                  offset(anchorShift, 0),
                ]
              : []),
          ]}>
          <DropdownMenuPopup
            expanded={expanded}
            onDismissRequest={() => setExpanded(false)}
            properties={POPUP_PROPERTIES}
            modifiers={[
              ...(centered
                ? [onSizeChanged(({width}) => setMenuWidth(width))]
                : []),
              padding(0, ANCHOR_GAP, 0, ANCHOR_GAP),
            ]}>
            <DropdownMenuGroup>{children}</DropdownMenuGroup>
          </DropdownMenuPopup>
        </Box>
      </Box>
    </Host>
  )
}

/**
 * A section of the menu, divided from the one above, with an optional label.
 */
export function NativeSection({title, divider, children}: NativeSectionProps) {
  const t = useTheme()
  const labelStyle = useComposeTextStyle([a.text_sm, a.font_semi_bold])
  return (
    <>
      {/* `MenuDefaults.HorizontalDividerPadding` */}
      {divider && <HorizontalDivider modifiers={[padding(12, 2, 12, 2)]} />}
      {title && (
        <Text
          style={labelStyle}
          color={t.atoms.text.color}
          modifiers={[padding(12, 8, 12, 4)]}>
          {title}
        </Text>
      )}
      {children}
    </>
  )
}

/**
 * A menu row, with its icon on the leading side. Radio items are selectable
 * items: when selected, they get a tinted pill, a primary-coloured label and a
 * leading check. Their leading slot is always there, so the text doesn't move
 * when the check appears, and a radio item's icon goes on the trailing side.
 */
export function NativeItem({
  title,
  glyph,
  image,
  selected,
  destructive,
  disabled,
  testID,
  onPress,
}: NativeItemProps) {
  const t = useTheme()
  const {control} = useNativeMenuContext()
  const position = useContext(ItemPositionContext)
  const textStyle = useComposeTextStyle([a.text_md, a.font_medium])
  const icon = drawable(glyph)
  const destructiveColor = destructive ? t.palette.negative_500 : undefined
  /*
   * Dark themes go a shade lighter, so the selected pill and its label don't
   * turn muddy. Their palettes run the other way, so that's a higher number.
   */
  const dark = t.scheme === 'dark'
  const selectedPill = dark ? t.palette.primary_100 : t.palette.primary_50
  const selectedContent = dark ? t.palette.primary_600 : t.palette.primary_500

  const modifiers = [
    // Also sets the menu's min width, which is its widest item's.
    defaultMinSize({minWidth: MIN_WIDTH}),
    ...(testID ? [testIDModifier(testID)] : []),
  ]
  const onClick = () => {
    control.close()
    onPress()
  }
  const text = <Text style={textStyle}>{title}</Text>
  const itemIcon = image ? (
    <Image
      source={image.androidSource}
      modifiers={[size(ICON_SIZE, ICON_SIZE)]}
    />
  ) : (
    icon && <Icon source={icon} size={ICON_SIZE} />
  )

  if (selected !== undefined) {
    return (
      <SelectableDropdownMenuItem
        selected={selected}
        shapes={position}
        enabled={!disabled}
        colors={{
          textColor: destructiveColor,
          trailingContentColor: destructiveColor ?? t.atoms.text.color,
          selectedContainerColor: selectedPill,
          selectedTextColor: destructiveColor ?? selectedContent,
          selectedTrailingContentColor: destructiveColor ?? selectedContent,
        }}
        modifiers={modifiers}
        onClick={onClick}>
        <SelectableDropdownMenuItem.Text>
          {text}
        </SelectableDropdownMenuItem.Text>
        <SelectableDropdownMenuItem.LeadingIcon>
          <Spacer modifiers={[size(ICON_SIZE, ICON_SIZE)]} />
        </SelectableDropdownMenuItem.LeadingIcon>
        {CHECK && (
          <SelectableDropdownMenuItem.SelectedLeadingIcon>
            {/*
             * The `size` prop would apply before the padding and squeeze the
             * glyph, so size it after.
             */}
            <Icon
              source={CHECK}
              tint={selectedContent}
              modifiers={[
                padding(CHECK_INSET, CHECK_INSET, CHECK_INSET, CHECK_INSET),
                size(CHECK_SIZE, CHECK_SIZE),
              ]}
            />
          </SelectableDropdownMenuItem.SelectedLeadingIcon>
        )}
        {itemIcon && (
          <SelectableDropdownMenuItem.TrailingContent>
            {itemIcon}
          </SelectableDropdownMenuItem.TrailingContent>
        )}
      </SelectableDropdownMenuItem>
    )
  }

  return (
    <DropdownMenuItem
      shape={position}
      enabled={!disabled}
      elementColors={{
        textColor: destructiveColor,
        leadingIconColor: destructiveColor ?? t.atoms.text.color,
      }}
      modifiers={modifiers}
      onClick={onClick}>
      <DropdownMenuItem.Text>{text}</DropdownMenuItem.Text>
      {itemIcon && (
        <DropdownMenuItem.LeadingIcon>{itemIcon}</DropdownMenuItem.LeadingIcon>
      )}
    </DropdownMenuItem>
  )
}
