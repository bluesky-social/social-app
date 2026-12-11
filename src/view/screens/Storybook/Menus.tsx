import {useState} from 'react'
import {View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as Search} from '#/components/icons/MagnifyingGlass'
import {Trash_Stroke2_Corner0_Rounded as Trash} from '#/components/icons/Trash'
import * as InlineMenu from '#/components/InlineMenu'
import * as Menu from '#/components/Menu'
import {Text} from '#/components/Typography'
// import {useDialogStateControlContext} from '#/state/dialogs'

export function Menus() {
  const t = useTheme()
  const menuControl = Menu.useMenuControl()
  const [sort, setSort] = useState<'top' | 'oldest' | 'newest'>('top')
  // const {closeAllDialogs} = useDialogStateControlContext()

  return (
    <View style={[a.gap_md]}>
      <View style={[a.flex_row, a.align_start]}>
        <Menu.Root control={menuControl}>
          <Menu.Trigger label="Open basic menu">
            {({state, props}) => {
              return (
                <Text
                  {...props}
                  style={[
                    a.py_sm,
                    a.px_md,
                    a.rounded_sm,
                    t.atoms.bg_contrast_50,
                    (state.hovered || state.focused || state.pressed) && [
                      t.atoms.bg_contrast_200,
                    ],
                  ]}>
                  Open
                </Text>
              )
            }}
          </Menu.Trigger>

          <Menu.Outer>
            <Menu.Group>
              <Menu.Item label="Click me" onPress={() => {}}>
                <Menu.ItemIcon icon={Search} />
                <Menu.ItemText>Click me</Menu.ItemText>
              </Menu.Item>

              <Menu.Item
                label="Another item"
                onPress={() => menuControl.close()}>
                <Menu.ItemText>Another item</Menu.ItemText>
              </Menu.Item>
            </Menu.Group>

            <Menu.Divider />

            <Menu.Group>
              <Menu.Item label="Click me" onPress={() => {}}>
                <Menu.ItemIcon icon={Search} />
                <Menu.ItemText>Click me</Menu.ItemText>
              </Menu.Item>

              <Menu.Item
                label="Another item"
                onPress={() => menuControl.close()}>
                <Menu.ItemText>Another item</Menu.ItemText>
              </Menu.Item>
            </Menu.Group>

            <Menu.Divider />

            <Menu.Item label="Click me" onPress={() => {}}>
              <Menu.ItemIcon icon={Search} />
              <Menu.ItemText>Click me</Menu.ItemText>
            </Menu.Item>
          </Menu.Outer>
        </Menu.Root>
      </View>

      <View style={[a.flex_row, a.align_start]}>
        <InlineMenu.Root>
          <InlineMenu.Trigger label="Open inline menu">
            {({state, props}) => {
              return (
                <Text
                  {...props}
                  style={[
                    a.py_sm,
                    a.px_md,
                    a.rounded_sm,
                    t.atoms.bg_contrast_50,
                    (state.hovered || state.focused || state.pressed) && [
                      t.atoms.bg_contrast_200,
                    ],
                  ]}>
                  Open inline menu
                </Text>
              )
            }}
          </InlineMenu.Trigger>

          <InlineMenu.Outer>
            <InlineMenu.Item label="Search" onPress={() => {}}>
              <InlineMenu.ItemText>Search</InlineMenu.ItemText>
              <InlineMenu.ItemIcon icon={Search} position="right" />
            </InlineMenu.Item>
            <InlineMenu.Item label="Disabled" onPress={() => {}} disabled>
              <InlineMenu.ItemText>Disabled</InlineMenu.ItemText>
            </InlineMenu.Item>

            <InlineMenu.LabelText>Reply sorting</InlineMenu.LabelText>
            {(['top', 'oldest', 'newest'] as const).map(value => (
              <InlineMenu.Item
                key={value}
                label={value}
                onPress={() => setSort(value)}>
                <InlineMenu.ItemText>{value}</InlineMenu.ItemText>
                <InlineMenu.ItemRadio selected={sort === value} />
              </InlineMenu.Item>
            ))}

            <InlineMenu.Divider />

            <InlineMenu.Item label="Delete" onPress={() => {}} destructive>
              <InlineMenu.ItemText>Delete</InlineMenu.ItemText>
              <InlineMenu.ItemIcon icon={Trash} position="right" />
            </InlineMenu.Item>
          </InlineMenu.Outer>
        </InlineMenu.Root>
      </View>
    </View>
  )
}
