import {useImperativeHandle} from 'react'
import {type GestureResponderEvent} from 'react-native'
import {act, render, renderHook} from '@testing-library/react-native'

import {
  createDialogControl,
  useDialogControl,
  useQueuedOpen,
} from '#/components/Dialog/context'
import {
  type DialogControlProps,
  type DialogControlRefProps,
} from '#/components/Dialog/types'

jest.mock('#/env', () => ({IS_DEV: true}))

function FakeOuter({
  control,
  handle,
}: {
  control: DialogControlProps
  handle: DialogControlRefProps
}) {
  useImperativeHandle(control.ref, () => handle)
  useQueuedOpen(control)
  return null
}

afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

describe('dialog control', () => {
  it('forwards the press event so an iOS popover can anchor to its trigger', () => {
    const {result} = renderHook(useDialogControl)
    const open = jest.fn()
    result.current.ref.current = {open, close: jest.fn()}
    const event = {nativeEvent: {target: 42}} as GestureResponderEvent

    result.current.open(event)

    expect(open).toHaveBeenCalledWith(event)
  })

  it('preserves programmatic opens and existing open options', () => {
    const {result} = renderHook(useDialogControl)
    const open = jest.fn()
    result.current.ref.current = {open, close: jest.fn()}

    result.current.open()
    result.current.open({index: 1})

    expect(open).toHaveBeenNthCalledWith(1, undefined)
    expect(open).toHaveBeenNthCalledWith(2, {index: 1})
  })

  it('forwards the source view tag used to anchor native presentations', () => {
    const {result} = renderHook(useDialogControl)
    const open = jest.fn()
    result.current.ref.current = {open, close: jest.fn()}

    result.current.open({sourceViewTag: 42})

    expect(open).toHaveBeenCalledWith({sourceViewTag: 42})
  })

  it('leaves post-close callbacks to the presentation to run after dismissal', () => {
    const {result} = renderHook(useDialogControl)
    const close = jest.fn()
    const onClosed = jest.fn()
    result.current.ref.current = {open: jest.fn(), close}

    result.current.close(onClosed)

    expect(close).toHaveBeenCalledWith(onClosed)
    expect(onClosed).not.toHaveBeenCalled()
  })

  it('returns the same control across renders', () => {
    const {result, rerender} = renderHook(useDialogControl)
    const control = result.current

    rerender({})

    expect(result.current).toBe(control)
  })

  it('presents an open made before its Outer attached once it attaches', () => {
    const control = createDialogControl()
    const handle = {open: jest.fn(), close: jest.fn()}

    control.open({sourceViewTag: 42})
    render(<FakeOuter control={control} handle={handle} />)

    expect(handle.open).toHaveBeenCalledTimes(1)
    expect(handle.open).toHaveBeenCalledWith({sourceViewTag: 42})
  })

  it('drops a queued open if no Outer attaches before the next task', () => {
    jest.useFakeTimers()
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const control = createDialogControl()
    const handle = {open: jest.fn(), close: jest.fn()}

    control.open()
    act(() => {
      jest.runOnlyPendingTimers()
    })
    render(<FakeOuter control={control} handle={handle} />)

    expect(warn).toHaveBeenCalledTimes(1)
    expect(handle.open).not.toHaveBeenCalled()
  })

  it('cancels a queued open on close', () => {
    const control = createDialogControl()
    const handle = {open: jest.fn(), close: jest.fn()}

    control.open()
    control.close()
    render(<FakeOuter control={control} handle={handle} />)

    expect(handle.open).not.toHaveBeenCalled()
    expect(handle.close).not.toHaveBeenCalled()
  })
})
