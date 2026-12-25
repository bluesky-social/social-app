import type * as Dialog from '#/components/Dialog'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {type NanoGlyphName} from '#/components/icons/glyphMaps'
import {
  type ItemProps as MenuItemProps,
  type OuterProps as MenuOuterProps,
  type TriggerProps as MenuTriggerProps,
} from '#/components/Menu/types'

export type MenuAlign = 'start' | 'center'

export type RootProps = React.PropsWithChildren<{
  control?: Dialog.DialogControlProps
  /**
   * Where an Android menu lines up with its trigger. iOS and web place their
   * menus themselves.
   */
  align?: MenuAlign
}>

export type TriggerProps = MenuTriggerProps

/**
 * `showCancel` and `popover` only apply while the menu falls back to a sheet.
 */
export type OuterProps = MenuOuterProps

export type ItemProps = {
  children: React.ReactNode
  label: string
  /** Native menus have no press event. */
  onPress: () => void
  destructive?: boolean
  disabled?: boolean
  /** Applies on web and in the bottom sheet fallback. */
  accessibilityState?: MenuItemProps['accessibilityState']
  /**
   * Set on the native row, for E2E tests. iOS may not pass it on to the
   * system menu.
   */
  testID?: string
}

export type ItemTextProps = {
  children: string
}

export type ItemIconProps = {
  /**
   * Native menus draw the icon's glyph as a native symbol, so only icons that
   * render as nano-icons glyphs show up there.
   */
  icon: React.ComponentType<SVGIconProps> & {glyph?: NanoGlyphName}
}

/**
 * A full-colour image, for what a glyph can't show, like a colour swatch.
 * Native menus can't render views, so they show a native copy of it instead:
 * an image in the app's asset catalog on iOS, and a bundled image on Android.
 * The sheet and web menus render `children`.
 */
export type ItemImageProps = {
  iosAssetName: string
  /** A `require`d image. */
  androidSource: number
  children: React.ReactNode
}

export type NativeItemImage = Omit<ItemImageProps, 'children'>

export type ItemRadioProps = {
  selected: boolean
}

export type LabelTextProps = {
  children: string
}

export type NativeRootProps = React.PropsWithChildren<{
  control: Dialog.DialogControlProps
  /** The rendered `Trigger`, hosted as the menu's anchor. */
  trigger: React.ReactElement
  align: MenuAlign
  /**
   * Called the first time the menu opens. Only iOS uses it: on Android, the
   * trigger's own `onPress` opens the menu.
   */
  onOpen?: () => void
}>

export type NativeSectionProps = React.PropsWithChildren<{
  title?: string
  /**
   * Whether to separate this section from the one above. Android only: iOS
   * separates sections itself.
   */
  divider?: boolean
}>

/**
 * An item's place among all the items of the menu, which Android shapes it
 * by. Counts each element in `Outer` as one item, so a custom component that
 * renders several items, or none, throws the count off.
 */
export type ItemPosition = {
  index: number
  count: number
}

export type NativeItemProps = {
  title: string
  glyph?: NanoGlyphName
  /** Shown in place of the glyph. */
  image?: NativeItemImage
  /** Set for radio items, i.e. those with an `ItemRadio`. */
  selected?: boolean
  destructive: boolean
  disabled: boolean
  testID?: string
  onPress: () => void
}
