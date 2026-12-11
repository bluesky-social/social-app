import {Text} from 'react-native'
import {render, screen} from '@testing-library/react-native'

import * as InlineMenu from '#/components/InlineMenu/index.web'

jest.mock('#/components/Menu', () => {
  const {Text: RNText} =
    require('react-native') as typeof import('react-native')
  const Passthrough = ({children}: {children: React.ReactNode}) => children
  return {
    Root: Passthrough,
    Trigger: () => null,
    Outer: Passthrough,
    Group: Passthrough,
    Item: Passthrough,
    ItemText: ({children}: {children: string}) => <RNText>{children}</RNText>,
    ItemIcon: ({position = 'left'}: {position?: string}) => (
      <RNText>{`icon:${position}`}</RNText>
    ),
    ItemRadio: () => null,
    LabelText: ({children}: {children: string}) => <RNText>{children}</RNText>,
    Divider: () => null,
    useMenuControl: jest.fn(),
  }
})

const Icon = () => null

describe('InlineMenu (web)', () => {
  it('positions icons by their order around the item text', () => {
    render(
      <InlineMenu.Outer>
        <InlineMenu.Item label="Before" onPress={() => {}}>
          <InlineMenu.ItemIcon icon={Icon} />
          <InlineMenu.ItemText>Before</InlineMenu.ItemText>
        </InlineMenu.Item>
        <InlineMenu.Item label="After" onPress={() => {}}>
          <>
            <InlineMenu.ItemText>After</InlineMenu.ItemText>
          </>
          <InlineMenu.ItemIcon icon={Icon} />
        </InlineMenu.Item>
      </InlineMenu.Outer>,
    )

    expect(
      screen.UNSAFE_root.findAllByType(Text).map(node => node.props.children),
    ).toEqual(['icon:left', 'Before', 'After', 'icon:right'])
  })
})
