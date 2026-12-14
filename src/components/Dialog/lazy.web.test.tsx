import {Text} from 'react-native'
import {act, render, screen} from '@testing-library/react-native'

import {createDialogControl} from '#/components/Dialog/context'
import {Outer} from '#/components/Dialog/index.web'
import {type DialogControlRefProps} from '#/components/Dialog/types'

const mockSetDialogIsOpen = jest.fn()
const mockActiveDialogs = {
  current: new Map<string, React.RefObject<DialogControlRefProps | null>>(),
}
const mockUseDialogStateControlContext = jest.fn(() => ({
  setDialogIsOpen: mockSetDialogIsOpen,
}))

jest.mock('@lingui/react', () => ({
  useLingui: () => ({_: (value: {message: string}) => value.message}),
}))
jest.mock('#/state/dialogs', () => ({
  useDialogStateContext: () => ({activeDialogs: mockActiveDialogs}),
  useDialogStateControlContext: () => mockUseDialogStateControlContext(),
}))
jest.mock('#/state/a11y', () => ({
  useA11y: () => ({reduceMotionEnabled: true}),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  flatten: (style: unknown) => style,
  web: () => ({}),
  useBreakpoints: () => ({gtMobile: true}),
  useTheme: () => ({atoms: {bg: {}}, palette: {black: '#000'}}),
}))
jest.mock('#/logger', () => ({logger: {error: jest.fn()}}))
jest.mock('#/components/Portal', () => ({
  Portal: ({children}: {children: React.ReactNode}) => <>{children}</>,
}))
jest.mock('react-remove-scroll-bar', () => ({RemoveScrollBar: () => null}))
jest.mock('#/components/Button', () => ({Button: () => null}))
jest.mock('#/components/icons/Times', () => ({
  TimesLarge_Stroke2_Corner0_Rounded: () => null,
}))

function renderOuter(props: {onOpen?: () => void; onClose?: () => void} = {}) {
  const control = createDialogControl()
  render(
    <Outer control={control} {...props}>
      <Text>content</Text>
    </Outer>,
  )
  return control
}

const isOpen = () => screen.queryByText('content') !== null

beforeEach(() => {
  jest.clearAllMocks()
  mockActiveDialogs.current.clear()
})

describe('Dialog.Outer lazy mount (web)', () => {
  it("doesn't run the dialog's hooks before the first open", () => {
    const control = renderOuter()

    expect(control.ref.current).not.toBeNull()
    expect(mockUseDialogStateControlContext).not.toHaveBeenCalled()
    expect(mockActiveDialogs.current.size).toBe(0)
  })

  it('opens, closes and reopens', () => {
    const onOpen = jest.fn()
    const control = renderOuter({onOpen})

    act(() => control.open())
    expect(isOpen()).toBe(true)
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(mockSetDialogIsOpen).toHaveBeenLastCalledWith(control.id, true)

    act(() => control.close())
    expect(isOpen()).toBe(false)

    act(() => control.open())
    expect(isOpen()).toBe(true)
    expect(onOpen).toHaveBeenCalledTimes(2)
  })

  it('stays closed when closed in the same update as the first open', () => {
    const onOpen = jest.fn()
    const control = renderOuter({onOpen})

    act(() => {
      control.open()
      control.close()
    })

    expect(isOpen()).toBe(false)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('registers for closeAllDialogs once mounted', () => {
    const control = renderOuter()
    act(() => control.open())

    act(() => mockActiveDialogs.current.get(control.id)?.current?.close())

    expect(isOpen()).toBe(false)
  })

  it('still runs the close callback and onClose before the first open', () => {
    jest.useFakeTimers()
    const onClose = jest.fn()
    const callback = jest.fn()
    const control = renderOuter({onClose})

    act(() => control.close(callback))
    act(() => {
      jest.runAllTimers()
    })

    expect(callback).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(isOpen()).toBe(false)
    jest.useRealTimers()
  })
})
