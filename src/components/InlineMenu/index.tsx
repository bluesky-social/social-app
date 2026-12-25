import {isValidElement, useEffect, useRef} from 'react'
import {type View} from 'react-native'
import flattenReactChildren from 'react-keyed-flatten-children'

import * as Dialog from '#/components/Dialog'
import {useInteractionState} from '#/components/hooks/useInteractionState'
import {type NanoGlyphName} from '#/components/icons/glyphMaps'
import {
  Context,
  ItemPositionContext,
  useInlineMenuContext,
  useNativeMenuContext,
} from '#/components/InlineMenu/context'
import {
  NativeItem,
  NativeRoot,
  NativeSection,
} from '#/components/InlineMenu/native'
import {getSections, MenuOuter} from '#/components/InlineMenu/sections'
import {
  type ItemIconProps,
  type ItemImageProps,
  type ItemProps,
  type ItemRadioProps,
  type ItemTextProps,
  type LabelTextProps,
  type NativeItemImage,
  type OuterProps,
  type RootProps,
  type TriggerProps,
} from '#/components/InlineMenu/types'
import * as Menu from '#/components/Menu'
import {useAnalytics} from '#/analytics'
import {IS_ANDROID, IS_DEV, IS_IOS} from '#/env'

export {type MenuControlProps, useMenuControl} from '#/components/Menu'

/**
 * A menu that opens as the platform's own menu, anchored to its trigger:
 * a SwiftUI `Menu` on iOS, a Material 3 Expressive menu on Android, and the
 * usual dropdown on web. Its parts mirror `Menu`'s, limited to what native
 * menus can show: text, icons, images and radios, in sections split by `Divider`s
 * and titled by `LabelText`s.
 *
 * `Trigger` and `Outer` must be direct children of `Root`, since a native
 * menu holds its anchor and its items in one view. Items, dividers and
 * labels must be direct children of `Outer`, too.
 *
 * iOS menus can't be opened from code, so `control.open()` does nothing
 * there.
 *
 * Falls back to a `Menu` bottom sheet while the `native_menus:enable` gate
 * is off.
 */
export function Root({children, control, align = 'start'}: RootProps) {
  const ax = useAnalytics()
  const defaultControl = Dialog.useDialogControl()
  const triggerOnPress = useRef<() => void>(undefined)
  const parts = ax.features.enabled(ax.features.NativeMenusEnable)
    ? getParts(children)
    : undefined

  if (!parts) {
    return (
      <Menu.Root control={control}>
        <Context.Provider value={{inline: false}}>{children}</Context.Provider>
      </Menu.Root>
    )
  }

  const resolvedControl = control ?? defaultControl
  return (
    <Context.Provider
      value={{
        inline: true,
        control: resolvedControl,
        setTriggerOnPress: onPress => {
          triggerOnPress.current = onPress
        },
      }}>
      <NativeRoot
        control={resolvedControl}
        trigger={parts.trigger}
        align={align}
        onOpen={() => triggerOnPress.current?.()}>
        {parts.outer}
      </NativeRoot>
      {parts.rest}
    </Context.Provider>
  )
}

function getParts(children: React.ReactNode) {
  let trigger: React.ReactElement<TriggerProps> | undefined
  let outer: React.ReactElement<OuterProps> | undefined
  const rest: React.ReactNode[] = []
  for (const child of flattenReactChildren(children)) {
    if (
      !trigger &&
      isValidElement<TriggerProps>(child) &&
      child.type === Trigger
    ) {
      trigger = child
    } else if (
      !outer &&
      isValidElement<OuterProps>(child) &&
      child.type === Outer
    ) {
      outer = child
    } else {
      rest.push(child)
    }
  }
  if (!trigger || !outer) {
    if (IS_DEV) {
      console.warn(
        'InlineMenu.Root needs InlineMenu.Trigger and InlineMenu.Outer as direct children. Falling back to a bottom sheet.',
      )
    }
    return undefined
  }
  return {trigger, outer, rest}
}

export function Trigger(props: TriggerProps) {
  const context = useInlineMenuContext()
  if (!context.inline) return <Menu.Trigger {...props} />
  return <NativeTrigger {...props} />
}

function NativeTrigger({children, label, role = 'button', hint}: TriggerProps) {
  const {control, setTriggerOnPress} = useNativeMenuContext()
  const ref = useRef<React.ComponentRef<typeof View>>(null)
  const {state: focused, onIn: onFocus, onOut: onBlur} = useInteractionState()
  const {
    state: pressed,
    onIn: onPressIn,
    onOut: onPressOut,
  } = useInteractionState()

  const trigger = children({
    IS_NATIVE: true,
    control,
    state: {hovered: false, focused, pressed},
    props: {
      ref,
      onPress: () => {
        // On iOS, the SwiftUI menu around the trigger opens itself.
        if (IS_ANDROID) control.open()
      },
      onFocus,
      onBlur,
      onPressIn,
      onPressOut,
      accessibilityHint: hint,
      accessibilityLabel: label,
      accessibilityRole: role,
    },
  })

  /*
   * Consumers often wrap `props.onPress` to log or prefetch. On iOS, the
   * trigger never gets the tap, so hand that wrapper to the menu, which calls
   * it the first time it opens.
   */
  const ownOnPress = isValidElement<{onPress?: () => void}>(trigger)
    ? trigger.props.onPress
    : undefined
  useEffect(() => {
    if (IS_IOS) setTriggerOnPress(ownOnPress)
  })

  return trigger
}

export function Outer({children, ...props}: OuterProps) {
  const context = useInlineMenuContext()
  const sections = getSections(children, {LabelText, Divider})

  if (!context.inline) {
    return <MenuOuter {...props} sections={sections} Item={Item} />
  }

  const starts: number[] = []
  let count = 0
  for (const section of sections) {
    starts.push(count)
    count += section.items.length
  }

  return sections.map((section, i) => (
    <NativeSection key={section.key} title={section.title} divider={i > 0}>
      {section.items.map((item, j) => (
        <ItemPositionContext.Provider
          key={isValidElement(item) ? item.key : j}
          value={{index: starts[i] + j, count}}>
          {item}
        </ItemPositionContext.Provider>
      ))}
    </NativeSection>
  ))
}

export function Item(props: ItemProps) {
  const context = useInlineMenuContext()
  if (!context.inline) return <Menu.Item {...props} />

  const {
    children,
    label,
    onPress,
    destructive = false,
    disabled = false,
    testID,
  } = props
  /*
   * Native menu rows take a title, an icon and a checked state rather than
   * views, so read them off the item's parts.
   */
  let title = ''
  let glyph: NanoGlyphName | undefined
  let image: NativeItemImage | undefined
  let selected: boolean | undefined
  for (const child of flattenReactChildren(children)) {
    if (isValidElement<ItemTextProps>(child) && child.type === ItemText) {
      title += child.props.children
    } else if (
      isValidElement<ItemIconProps>(child) &&
      child.type === ItemIcon
    ) {
      glyph ??= child.props.icon.glyph
    } else if (
      isValidElement<ItemImageProps>(child) &&
      child.type === ItemImage
    ) {
      image ??= {
        iosAssetName: child.props.iosAssetName,
        androidSource: child.props.androidSource,
      }
    } else if (
      isValidElement<ItemRadioProps>(child) &&
      child.type === ItemRadio
    ) {
      selected = child.props.selected
    }
  }

  return (
    <NativeItem
      title={title || label}
      glyph={glyph}
      image={image}
      selected={selected}
      destructive={destructive}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
    />
  )
}

/*
 * In an inline menu, `Item` and `Outer` read these parts' props instead of
 * rendering them.
 */

export function ItemText({children}: ItemTextProps) {
  const context = useInlineMenuContext()
  if (context.inline) return null
  return <Menu.ItemText>{children}</Menu.ItemText>
}

export function ItemIcon({icon}: ItemIconProps) {
  const context = useInlineMenuContext()
  if (context.inline) return null
  return <Menu.ItemIcon icon={icon} />
}

export function ItemImage({children}: ItemImageProps) {
  const context = useInlineMenuContext()
  if (context.inline) return null
  return children
}

export function ItemRadio({selected}: ItemRadioProps) {
  const context = useInlineMenuContext()
  if (context.inline) return null
  return <Menu.ItemRadio selected={selected} />
}

export function LabelText({children}: LabelTextProps) {
  const context = useInlineMenuContext()
  if (context.inline) return null
  return <Menu.LabelText>{children}</Menu.LabelText>
}

export function Divider() {
  return null
}
