import {Activity, useEffect} from 'react'
import {act, render} from '@testing-library/react-native'

import {useOnKeyChange} from '#/lib/hooks/useOnKeyChange'

function Probe({
  k,
  onKeyChange,
  onEffect = () => {},
}: {
  k: string | boolean | undefined
  onKeyChange: () => void
  onEffect?: () => void
}) {
  useOnKeyChange(k, onKeyChange)
  useEffect(onEffect, [onEffect])
  return null
}

describe('useOnKeyChange', () => {
  it('runs on mount and when the key changes, not on re-render', () => {
    const fn = jest.fn()
    const {rerender} = render(<Probe k="a" onKeyChange={fn} />)
    expect(fn).toHaveBeenCalledTimes(1)
    rerender(<Probe k="a" onKeyChange={fn} />)
    expect(fn).toHaveBeenCalledTimes(1)
    rerender(<Probe k="b" onKeyChange={fn} />)
    expect(fn).toHaveBeenCalledTimes(2)
    rerender(<Probe k="a" onKeyChange={fn} />)
    expect(fn).toHaveBeenCalledTimes(3)
  })

  it('skips undefined and false keys', () => {
    const fn = jest.fn()
    const {rerender} = render(<Probe k={undefined} onKeyChange={fn} />)
    rerender(<Probe k={false} onKeyChange={fn} />)
    expect(fn).not.toHaveBeenCalled()
    rerender(<Probe k="a" onKeyChange={fn} />)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('calls the latest fn', () => {
    const first = jest.fn()
    const second = jest.fn()
    const {rerender} = render(<Probe k="a" onKeyChange={first} />)
    rerender(<Probe k="b" onKeyChange={second} />)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('does not run again when a hidden <Activity> is shown', () => {
    const fn = jest.fn()
    const effect = jest.fn()
    function Screen({mode}: {mode: 'visible' | 'hidden'}) {
      return (
        <Activity mode={mode}>
          <Probe k="a" onKeyChange={fn} onEffect={effect} />
        </Activity>
      )
    }
    const {rerender} = render(<Screen mode="visible" />)
    act(() => rerender(<Screen mode="hidden" />))
    act(() => rerender(<Screen mode="visible" />))
    // A plain effect runs again, which is what this hook guards against
    expect(effect).toHaveBeenCalledTimes(2)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
