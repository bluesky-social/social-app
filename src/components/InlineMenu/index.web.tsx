import {getSections, MenuOuter} from '#/components/InlineMenu/sections'
import {
  type ItemIconProps,
  type ItemImageProps,
  type ItemProps,
  type ItemRadioProps,
  type ItemTextProps,
  type LabelTextProps,
  type OuterProps,
  type RootProps,
  type TriggerProps,
} from '#/components/InlineMenu/types'
import * as Menu from '#/components/Menu'

export {type MenuControlProps, useMenuControl} from '#/components/Menu'

/*
 * Web menus are already dropdowns anchored to their trigger, so these are
 * `Menu`'s parts, typed down to what native menus support.
 */

export const Root: (props: RootProps) => React.ReactNode = Menu.Root
export const Trigger: (props: TriggerProps) => React.ReactNode = Menu.Trigger
export const Item: (props: ItemProps) => React.ReactNode = Menu.Item
export const ItemText: (props: ItemTextProps) => React.ReactNode = Menu.ItemText
export const ItemIcon: (props: ItemIconProps) => React.ReactNode = Menu.ItemIcon
export function ItemImage({children}: ItemImageProps) {
  return children
}

export const ItemRadio: (props: ItemRadioProps) => React.ReactNode =
  Menu.ItemRadio
export const LabelText: (props: LabelTextProps) => React.ReactNode =
  Menu.LabelText
export const Divider: () => React.ReactNode = Menu.Divider

export function Outer({children, ...props}: OuterProps) {
  const sections = getSections(children, {LabelText, Divider})
  return <MenuOuter {...props} sections={sections} Item={Item} />
}
