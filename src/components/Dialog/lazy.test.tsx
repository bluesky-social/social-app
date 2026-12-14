import {View} from 'react-native'
import {act, render} from '@testing-library/react-native'

import {Outer} from '#/components/Dialog'
import {createDialogControl} from '#/components/Dialog/context'
import {type DialogOuterProps} from '#/components/Dialog/types'

const mockSetDialogIsOpen = jest.fn()
const mockUseDialogStateControlContext = jest.fn(() => ({
  setDialogIsOpen: mockSetDialogIsOpen,
  setFullyExpandedCount: () => {},
}))
const mockPresent = jest.fn()
const mockDismiss = jest.fn()
const mockSheetMounts = jest.fn()
type MockSheetProps = {
  sourceViewTag?: number
  onStateChange?: (event: {nativeEvent: {state: string}}) => void
}
let mockSheetProps: MockSheetProps = {}

jest.mock('#/state/dialogs', () => ({
  useDialogStateControlContext: () => mockUseDialogStateControlContext(),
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
jest.mock('@bsky.app/bottom-sheet', () => {
  const {forwardRef, useEffect, useImperativeHandle} =
    jest.requireActual<typeof import('react')>('react')
  return {
    BottomSheetSnapPoint: {Hidden: 0, Partial: 1, Full: 2},
    BottomSheet: forwardRef(
      (props: MockSheetProps, ref: React.Ref<unknown>) => {
        mockSheetProps = props
        useEffect(() => mockSheetMounts(), [])
        useImperativeHandle(ref, () => ({
          present: mockPresent,
          dismiss: mockDismiss,
        }))
        return null
      },
    ),
  }
})

function renderOuter(props: Partial<DialogOuterProps> = {}) {
  const control = createDialogControl()
  const utils = render(
    <Outer control={control} {...props}>
      {null}
    </Outer>,
  )
  return {control, ...utils}
}

beforeEach(() => {
  jest.clearAllMocks()
  mockSheetProps = {}
})

describe('Dialog.Outer lazy mount', () => {
  it("doesn't mount the sheet or run its hooks before the first open", () => {
    const {control} = renderOuter()

    expect(control.ref.current).not.toBeNull()
    expect(mockSheetMounts).not.toHaveBeenCalled()
    expect(mockUseDialogStateControlContext).not.toHaveBeenCalled()
  })

  it('presents with the requested options on the first open', () => {
    const onOpen = jest.fn()
    const {control} = renderOuter({onOpen, nativeOptions: {popover: 'always'}})

    act(() => control.open({sourceViewTag: 42}))

    expect(mockSheetMounts).toHaveBeenCalledTimes(1)
    expect(mockPresent).toHaveBeenCalledTimes(1)
    expect(mockSheetProps.sourceViewTag).toBe(42)
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(mockSetDialogIsOpen).toHaveBeenLastCalledWith(control.id, true)
  })

  it('anchors to the press that opened it after the press handlers return', () => {
    const {control} = renderOuter({nativeOptions: {popover: 'always'}})
    const event = {currentTarget: 7 as unknown}

    act(() => {
      control.open(event as never)
      // React Native clears currentTarget once the handlers return
      event.currentTarget = null
    })

    expect(mockSheetProps.sourceViewTag).toBe(7)
  })

  it('reopens the mounted sheet on later opens', () => {
    const onOpen = jest.fn()
    const {control} = renderOuter({onOpen})
    act(() => control.open())
    act(() => mockSheetProps.onStateChange?.({nativeEvent: {state: 'closed'}}))

    act(() => control.open())

    expect(mockSheetMounts).toHaveBeenCalledTimes(1)
    expect(mockPresent).toHaveBeenCalledTimes(2)
    expect(onOpen).toHaveBeenCalledTimes(2)
  })

  it('points the control at the mounted sheet', () => {
    const onClose = jest.fn()
    const callback = jest.fn()
    const {control} = renderOuter({onClose})
    act(() => control.open())

    act(() => control.close(callback))
    expect(mockDismiss).toHaveBeenCalledTimes(1)
    act(() => mockSheetProps.onStateChange?.({nativeEvent: {state: 'closed'}}))

    expect(callback).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('ignores close before the first open', () => {
    const onClose = jest.fn()
    const callback = jest.fn()
    const {control} = renderOuter({onClose})

    act(() => control.close(callback))

    expect(mockSheetMounts).not.toHaveBeenCalled()
    expect(mockDismiss).not.toHaveBeenCalled()
    expect(callback).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('cancels an open closed in the same update', () => {
    const {control} = renderOuter()

    act(() => {
      control.open()
      control.close()
    })

    expect(mockSheetMounts).not.toHaveBeenCalled()
    expect(mockPresent).not.toHaveBeenCalled()
  })

  it('presents when it mounts in the same update as the open', () => {
    const control = createDialogControl()
    const {rerender} = render(<View />)

    act(() => {
      control.open({index: 0})
      rerender(<Outer control={control}>{null}</Outer>)
    })

    expect(mockPresent).toHaveBeenCalledTimes(1)
  })

  it('keeps the press anchor when it mounts in the same update as the open', () => {
    const control = createDialogControl()
    const {rerender} = render(<View />)
    const event = {currentTarget: 7 as unknown}

    act(() => {
      control.open(event as never)
      // React Native clears currentTarget once the handlers return
      event.currentTarget = null
      rerender(
        <Outer control={control} nativeOptions={{popover: 'always'}}>
          {null}
        </Outer>,
      )
    })

    expect(mockSheetProps.sourceViewTag).toBe(7)
  })
})
