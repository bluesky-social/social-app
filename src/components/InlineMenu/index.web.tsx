import {cloneElement, isValidElement} from 'react'
import flattenReactChildren from 'react-keyed-flatten-children'

import {getSections, MenuOuter} from '#/components/InlineMenu/sections'
import {
  type ItemIconProps,
  type ItemProps,
  type ItemRadioProps,
  type ItemTextProps,
  type LabelTextProps,
  type OuterProps,
  type RootProps,
  type TriggerProps,
} from '#/components/InlineMenu/types'
import * as Menu from '#/components/Menu'
import {type ItemIconProps as MenuItemIconProps} from '#/components/Menu/types'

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
export const ItemRadio: (props: ItemRadioProps) => React.ReactNode =
  Menu.ItemRadio
export const LabelText: (props: LabelTextProps) => React.ReactNode =
  Menu.LabelText
export const Divider: () => React.ReactNode = Menu.Divider

export function Outer({children, ...props}: OuterProps) {
  const sections = getSections(children, {LabelText, Divider}).map(section => ({
    ...section,
    items: section.items.map(item =>
      isValidElement<ItemProps>(item) && item.type === Item
        ? cloneElement(item, {
            children: positionIcons(item.props.children),
          })
        : item,
    ),
  }))
  return <MenuOuter {...props} sections={sections} Item={Item} />
}

/*
 * `Menu.ItemIcon` takes a `position` for its spacing in the row, but its
 * place in the row comes from where it sits among the item's children, so
 * derive one from the other.
 */
function positionIcons(children: React.ReactNode) {
  let afterText = false
  return flattenReactChildren(children).map(child => {
    if (!isValidElement(child)) return child
    if (child.type === ItemText) afterText = true
    if (child.type !== ItemIcon) return child
    return cloneElement(child as React.ReactElement<MenuItemIconProps>, {
      position: afterText ? 'right' : 'left',
    })
  })
}
