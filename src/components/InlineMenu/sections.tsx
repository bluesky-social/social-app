import {Fragment, isValidElement} from 'react'
import flattenReactChildren from 'react-keyed-flatten-children'

import {
  type ItemProps,
  type LabelTextProps,
  type OuterProps,
} from '#/components/InlineMenu/types'
import * as Menu from '#/components/Menu'

export type Section = {
  key: React.Key
  title?: string
  items: React.ReactNode[]
}

/**
 * Splits `Outer`'s children into sections. A `Divider` ends a section, and a
 * `LabelText` starts one with itself as the title.
 */
export function getSections(
  children: React.ReactNode,
  {
    LabelText,
    Divider,
  }: {LabelText: React.ElementType; Divider: React.ElementType},
): Section[] {
  const sections: Section[] = []
  let current: Section | undefined

  for (const child of flattenReactChildren(children)) {
    if (isValidElement<LabelTextProps>(child) && child.type === LabelText) {
      current = {
        key: child.key ?? sections.length,
        title: child.props.children,
        items: [],
      }
      sections.push(current)
    } else if (isValidElement(child) && child.type === Divider) {
      current = undefined
    } else {
      if (!current) {
        current = {
          key: (isValidElement(child) && child.key) || sections.length,
          items: [],
        }
        sections.push(current)
      }
      current.items.push(child)
    }
  }

  return sections.filter(section => section.items.length > 0)
}

/**
 * Renders the menu as a regular `Menu`, a bottom sheet on native and a
 * dropdown on web, with each section as a `Menu.Group`.
 */
export function MenuOuter({
  sections,
  Item,
  ...props
}: OuterProps & {sections: Section[]; Item: React.ElementType}) {
  return (
    <Menu.Outer {...props}>
      {sections.map((section, i) => (
        <Fragment key={section.key}>
          {i > 0 && <Menu.Divider />}
          {section.title && <Menu.LabelText>{section.title}</Menu.LabelText>}
          <Menu.Group>
            {section.items.map(item =>
              // `Menu.Group` only renders `Menu.Item`s.
              isValidElement<ItemProps>(item) && item.type === Item ? (
                <Menu.Item key={item.key} {...item.props} />
              ) : (
                item
              ),
            )}
          </Menu.Group>
        </Fragment>
      ))}
    </Menu.Outer>
  )
}
