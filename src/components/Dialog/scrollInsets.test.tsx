import {ScrollView, Text} from 'react-native'
import {render} from '@testing-library/react-native'

import {ScrollableInner} from '#/components/Dialog'
import {Context} from '#/components/Dialog/context'
import {type DialogContextProps} from '#/components/Dialog/types'

const FULL = 2
const PARTIAL = 1

jest.mock('#/env', () => ({
  ...jest.requireActual<typeof import('#/env')>('#/env'),
  IS_IOS: true,
  IS_ANDROID: false,
}))
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual<typeof import('react-native-safe-area-context')>(
    'react-native-safe-area-context',
  ),
  useSafeAreaInsets: () => ({top: 0, right: 0, bottom: 34, left: 0}),
}))
jest.mock('react-native-reanimated', () => {
  const {View} = require('react-native') as typeof import('react-native')
  return {
    __esModule: true,
    default: {View, ScrollView: View, FlatList: View},
    useAnimatedStyle: () => ({}),
  }
})
jest.mock('react-native-worklets', () => ({scheduleOnRN: () => {}}))
jest.mock('react-native-keyboard-controller', () => ({
  useReanimatedKeyboardAnimation: () => ({height: {get: () => 0}}),
}))
jest.mock('#/view/com/util/List', () => ({List: () => null}))
jest.mock('@bsky.app/bottom-sheet', () => ({
  BottomSheetSnapPoint: {Hidden: 0, Partial: 1, Full: 2},
  BottomSheet: () => null,
}))

function renderScrollView(context: Partial<DialogContextProps>) {
  const value: DialogContextProps = {
    close: () => {},
    isNativeDialog: true,
    presentationBottomOffset: 0,
    isNativePopover: false,
    nativeSnapPoint: PARTIAL,
    disableDrag: false,
    preventDismiss: false,
    setDisableDrag: () => {},
    isWithinDialog: true,
    isHeightConstrained: false,
    setContentScrollViewTag: () => {},
    ...context,
  }
  const {UNSAFE_getByType} = render(
    <Context.Provider value={value}>
      <ScrollableInner label="Test">
        <Text>Content</Text>
      </ScrollableInner>
    </Context.Provider>,
  )
  return UNSAFE_getByType(ScrollView).props
}

describe('Dialog.ScrollableInner insets on iOS', () => {
  it('uses a fixed bottom inset when expanded and sized by its content', () => {
    const props = renderScrollView({nativeSnapPoint: FULL})
    expect(props.contentInsetAdjustmentBehavior).toBe('never')
    expect(props.contentInset).toEqual({bottom: 34})
  })

  it('has no inset at the partial detent', () => {
    const props = renderScrollView({nativeSnapPoint: PARTIAL})
    expect(props.contentInsetAdjustmentBehavior).toBe('never')
    expect(props.contentInset).toBeUndefined()
  })

  it('keeps automatic insets when the sheet sets its height', () => {
    const props = renderScrollView({
      nativeSnapPoint: FULL,
      isHeightConstrained: true,
    })
    expect(props.contentInsetAdjustmentBehavior).toBe('automatic')
    expect(props.contentInset).toBeUndefined()
  })
})
