import {useContext} from 'react'
import {Pressable, Text, View} from 'react-native'
import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {
  fireEvent,
  render as renderComponent,
  screen,
} from '@testing-library/react-native'

import * as Dialog from '#/components/Dialog'
import * as InlineMenu from '#/components/InlineMenu'
import {ItemPositionContext} from '#/components/InlineMenu/context'
import * as Native from '#/components/InlineMenu/native'
import {type ItemPosition} from '#/components/InlineMenu/types'
import * as env from '#/env'

jest.mock('#/env', () => ({
  __esModule: true,
  IS_IOS: true,
  IS_ANDROID: false,
  IS_NATIVE: true,
  IS_IPAD: false,
  IS_LIQUID_GLASS: false,
  IS_DEV: false,
}))
jest.mock('#/components/Dialog', () => ({
  Outer: jest.fn(() => null),
  Handle: () => null,
  ScrollableInner: () => null,
  useDialogControl: () => ({
    id: 'default',
    ref: {current: null},
    open: jest.fn(),
    close: jest.fn(),
  }),
}))
jest.mock('#/components/InlineMenu/native', () => {
  const {View} = require('react-native')
  return {
    NativeRoot: jest.fn(({trigger, children}) => (
      <View>
        {trigger}
        {children}
      </View>
    )),
    NativeSection: jest.fn(({children}) => <View>{children}</View>),
    NativeItem: jest.fn(() => null),
  }
})
jest.mock('#/components/Button', () => ({
  Button: () => null,
  ButtonText: () => null,
}))
jest.mock('#/components/Typography', () => ({Text: () => null}))
const mockGateEnabled = jest.fn(() => true)
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({
    features: {
      enabled: () => mockGateEnabled(),
      NativeMenusEnable: 'native_menus:enable',
    },
  }),
}))
jest.mock('#/alf', () => ({atoms: {}, useTheme: () => ({atoms: {}})}))

const i18n = setupI18n()
i18n.loadAndActivate({locale: 'en', messages: {}})

function render(menu: React.ReactElement) {
  return renderComponent(<I18nProvider i18n={i18n}>{menu}</I18nProvider>)
}

const BellIcon = Object.assign(() => null, {
  glyph: 'Bell_Stroke2_Corner0_Rounded' as const,
})

function itemProps() {
  return jest.mocked(Native.NativeItem).mock.calls.map(([props]) => props)
}

function sectionProps() {
  return jest
    .mocked(Native.NativeSection)
    .mock.calls.map(([{title, divider}]) => ({title, divider}))
}

function trigger() {
  return (
    <InlineMenu.Trigger label="Options" hint="Opens options">
      {({props}) => (
        <Pressable {...props} testID="trigger">
          <Text>Open</Text>
        </Pressable>
      )}
    </InlineMenu.Trigger>
  )
}

afterEach(() => {
  jest.clearAllMocks()
  jest.restoreAllMocks()
  mockGateEnabled.mockReturnValue(true)
})

describe('InlineMenu', () => {
  it('hosts the trigger and items in the native menu, without a sheet', () => {
    render(
      <InlineMenu.Root>
        {trigger()}
        <InlineMenu.Outer>
          <InlineMenu.Item label="Copy link" onPress={() => {}}>
            <InlineMenu.ItemText>Copy link</InlineMenu.ItemText>
          </InlineMenu.Item>
        </InlineMenu.Outer>
      </InlineMenu.Root>,
    )

    expect(Dialog.Outer).not.toHaveBeenCalled()
    expect(Native.NativeRoot).toHaveBeenCalled()
    expect(screen.getByTestId('trigger')).toBeTruthy()
    expect(itemProps()).toEqual([
      expect.objectContaining({title: 'Copy link', destructive: false}),
    ])
  })

  it('falls back to the sheet while the feature gate is off', () => {
    mockGateEnabled.mockReturnValue(false)
    render(
      <InlineMenu.Root>
        {trigger()}
        <InlineMenu.Outer>
          <InlineMenu.Item label="Copy link" onPress={() => {}}>
            <InlineMenu.ItemText>Copy link</InlineMenu.ItemText>
          </InlineMenu.Item>
        </InlineMenu.Outer>
      </InlineMenu.Root>,
    )

    expect(Native.NativeRoot).not.toHaveBeenCalled()
    expect(Dialog.Outer).toHaveBeenCalled()
  })

  it('falls back to the sheet when Outer is not a direct child', () => {
    function Items() {
      return <InlineMenu.Outer />
    }
    render(
      <InlineMenu.Root>
        {trigger()}
        <Items />
      </InlineMenu.Root>,
    )

    expect(Native.NativeRoot).not.toHaveBeenCalled()
    expect(Dialog.Outer).toHaveBeenCalled()
  })

  it('maps item text, icons, radios and states', () => {
    const onPress = jest.fn()
    render(
      <InlineMenu.Root>
        {trigger()}
        <InlineMenu.Outer>
          <InlineMenu.Item label="Notify" onPress={onPress} testID="notifyBtn">
            <InlineMenu.ItemText>Notify me</InlineMenu.ItemText>
            <InlineMenu.ItemIcon icon={BellIcon} />
          </InlineMenu.Item>
          <InlineMenu.Item label="Linear" onPress={() => {}}>
            <InlineMenu.ItemText>Linear</InlineMenu.ItemText>
            <InlineMenu.ItemRadio selected={false} />
          </InlineMenu.Item>
          <InlineMenu.Item
            label="Delete"
            onPress={() => {}}
            destructive
            disabled>
            <View />
          </InlineMenu.Item>
        </InlineMenu.Outer>
      </InlineMenu.Root>,
    )

    expect(itemProps()).toEqual([
      {
        title: 'Notify me',
        glyph: 'Bell_Stroke2_Corner0_Rounded',
        selected: undefined,
        destructive: false,
        disabled: false,
        testID: 'notifyBtn',
        onPress,
      },
      expect.objectContaining({title: 'Linear', selected: false}),
      // Without an ItemText, the accessibility label is the title.
      expect.objectContaining({
        title: 'Delete',
        destructive: true,
        disabled: true,
      }),
    ])
  })

  it('passes item images to the native item', () => {
    render(
      <InlineMenu.Root>
        {trigger()}
        <InlineMenu.Outer>
          <InlineMenu.Item label="Dawn" onPress={() => {}}>
            <InlineMenu.ItemImage iosAssetName="swatch-dawn" androidSource={7}>
              <View testID="swatch" />
            </InlineMenu.ItemImage>
            <InlineMenu.ItemText>Dawn</InlineMenu.ItemText>
            <InlineMenu.ItemRadio selected />
          </InlineMenu.Item>
        </InlineMenu.Outer>
      </InlineMenu.Root>,
    )

    expect(itemProps()).toEqual([
      expect.objectContaining({
        title: 'Dawn',
        image: {iosAssetName: 'swatch-dawn', androidSource: 7},
        selected: true,
      }),
    ])
    // The native menu shows the native copy, not the view.
    expect(screen.queryByTestId('swatch')).toBeNull()
  })

  it('splits sections at dividers and labels', () => {
    render(
      <InlineMenu.Root>
        {trigger()}
        <InlineMenu.Outer>
          <InlineMenu.Item label="A" onPress={() => {}}>
            <InlineMenu.ItemText>A</InlineMenu.ItemText>
          </InlineMenu.Item>
          <InlineMenu.LabelText>Show replies as</InlineMenu.LabelText>
          <InlineMenu.Item label="B" onPress={() => {}}>
            <InlineMenu.ItemText>B</InlineMenu.ItemText>
          </InlineMenu.Item>
          <InlineMenu.Divider />
          <InlineMenu.Item label="C" onPress={() => {}}>
            <InlineMenu.ItemText>C</InlineMenu.ItemText>
          </InlineMenu.Item>
          {/* A divider before a label doesn't add an empty section. */}
          <InlineMenu.Divider />
          <InlineMenu.LabelText>Sort</InlineMenu.LabelText>
          <InlineMenu.Item label="D" onPress={() => {}}>
            <InlineMenu.ItemText>D</InlineMenu.ItemText>
          </InlineMenu.Item>
        </InlineMenu.Outer>
      </InlineMenu.Root>,
    )

    expect(sectionProps()).toEqual([
      {title: undefined, divider: false},
      {title: 'Show replies as', divider: true},
      {title: undefined, divider: true},
      {title: 'Sort', divider: true},
    ])
    expect(itemProps().map(item => item.title)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('numbers the items across all sections', () => {
    const positions: Record<string, ItemPosition> = {}
    jest.mocked(Native.NativeItem).mockImplementation(function Item({title}) {
      positions[title] = useContext(ItemPositionContext)
      return <View />
    })

    render(
      <InlineMenu.Root>
        {trigger()}
        <InlineMenu.Outer>
          <InlineMenu.Item label="A" onPress={() => {}}>
            <InlineMenu.ItemText>A</InlineMenu.ItemText>
          </InlineMenu.Item>
          {false && (
            <InlineMenu.Item label="Hidden" onPress={() => {}}>
              <InlineMenu.ItemText>Hidden</InlineMenu.ItemText>
            </InlineMenu.Item>
          )}
          <InlineMenu.LabelText>Label</InlineMenu.LabelText>
          <>
            <InlineMenu.Item label="B" onPress={() => {}}>
              <InlineMenu.ItemText>B</InlineMenu.ItemText>
            </InlineMenu.Item>
            {null}
            <InlineMenu.Item label="C" onPress={() => {}}>
              <InlineMenu.ItemText>C</InlineMenu.ItemText>
            </InlineMenu.Item>
          </>
          <InlineMenu.Divider />
          <InlineMenu.Item label="D" onPress={() => {}}>
            <InlineMenu.ItemText>D</InlineMenu.ItemText>
          </InlineMenu.Item>
        </InlineMenu.Outer>
      </InlineMenu.Root>,
    )

    expect(positions).toEqual({
      A: {index: 0, count: 4},
      B: {index: 1, count: 4},
      C: {index: 2, count: 4},
      D: {index: 3, count: 4},
    })
  })

  it('opens from the trigger on Android only', () => {
    const control = {
      id: 'control',
      ref: {current: null},
      open: jest.fn(),
      close: jest.fn(),
    }
    const menu = (
      <InlineMenu.Root control={control}>
        {trigger()}
        <InlineMenu.Outer />
      </InlineMenu.Root>
    )

    render(menu)
    fireEvent.press(screen.getByTestId('trigger'))
    expect(control.open).not.toHaveBeenCalled()

    jest.replaceProperty(env, 'IS_IOS', false)
    jest.replaceProperty(env, 'IS_ANDROID', true)
    screen.rerender(<I18nProvider i18n={i18n}>{menu}</I18nProvider>)
    fireEvent.press(screen.getByTestId('trigger'))
    expect(control.open).toHaveBeenCalledTimes(1)
  })

  it("runs the trigger's own onPress when the menu opens on iOS", () => {
    const onPress = jest.fn()
    render(
      <InlineMenu.Root>
        <InlineMenu.Trigger label="Options">
          {({props}) => (
            <Pressable
              {...props}
              onPress={() => {
                onPress()
                props.onPress()
              }}>
              <Text>Open</Text>
            </Pressable>
          )}
        </InlineMenu.Trigger>
        <InlineMenu.Outer />
      </InlineMenu.Root>,
    )

    jest.mocked(Native.NativeRoot).mock.calls.at(-1)?.[0].onOpen?.()
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
