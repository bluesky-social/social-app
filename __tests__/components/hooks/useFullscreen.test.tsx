import {Text} from 'react-native'
import {act, render, renderHook} from '@testing-library/react-native'

import {
  isFullscreenLayoutSuspended,
  useFullscreen,
  useFullscreenLayoutSuspended,
} from '#/components/hooks/useFullscreen'

import {
  OnlyNearScreen,
  ViewportObserver,
} from '#/components/Post/Embed/VideoEmbed/ViewportObserver'

jest.mock('#/alf', () => ({atoms: {flex_1: {}, flex_row: {}}}))

jest.mock('#/env', () => ({
  IS_WEB: true,
  IS_WEB_FIREFOX: false,
  IS_WEB_SAFARI: false,
}))

const browserDocument = Object.assign(new EventTarget(), {
  fullscreenElement: null as HTMLElement | null,
  exitFullscreen: jest.fn(async () => {}),
})
const browserWindow = Object.assign(new EventTarget(), {
  scrollY: 936,
  scrollTo: jest.fn(),
  location: {href: 'https://example.test/profile'},
})
const originals = {
  document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
  window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
}

beforeEach(() => {
  jest.useFakeTimers()
  browserDocument.fullscreenElement = null
  browserWindow.location.href = 'https://example.test/profile'
  browserWindow.scrollTo.mockClear()
  for (const [name, value] of [
    ['document', browserDocument],
    ['window', browserWindow],
  ] as const) {
    Object.defineProperty(globalThis, name, {configurable: true, value})
  }
})

afterEach(() => {
  jest.useRealTimers()
  for (const name of ['document', 'window'] as const) {
    const descriptor = originals[name]
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else Reflect.deleteProperty(globalThis, name)
  }
})

function mountPlayer(requestFullscreen: () => Promise<void>) {
  const element = {requestFullscreen} as HTMLElement
  const player = renderHook(() => useFullscreen({current: element}))
  // The playback control and visibility observer subscribe separately.
  const observer = renderHook(useFullscreenLayoutSuspended)
  const changeFullscreen = (fullscreen: boolean) => {
    act(() => {
      browserDocument.fullscreenElement = fullscreen ? element : null
      browserDocument.dispatchEvent(new Event('fullscreenchange'))
    })
  }
  return {player, observer, changeFullscreen}
}

it('suspends video visibility work before the browser reports fullscreen and until scroll is restored', () => {
  const requestFullscreen = jest.fn(async () => {
    // A queued observer callback can run before React renders.
    expect(isFullscreenLayoutSuspended()).toBe(true)
  })
  const {player, observer, changeFullscreen} = mountPlayer(requestFullscreen)

  expect(observer.result.current).toBe(false)
  act(() => player.result.current[1]())
  expect(requestFullscreen).toHaveBeenCalledTimes(1)
  expect(player.result.current[0]).toBe(false)
  expect(observer.result.current).toBe(true)

  changeFullscreen(true)
  expect(player.result.current[0]).toBe(true)
  act(() => player.result.current[1]())
  expect(browserDocument.exitFullscreen).toHaveBeenCalledTimes(1)
  changeFullscreen(false)
  expect(player.result.current[0]).toBe(false)
  expect(observer.result.current).toBe(true)
  act(() => jest.advanceTimersByTime(99))
  expect(browserWindow.scrollTo).not.toHaveBeenCalled()
  expect(observer.result.current).toBe(true)

  browserWindow.scrollTo.mockImplementationOnce(() => {
    expect(isFullscreenLayoutSuspended()).toBe(true)
  })
  act(() => jest.advanceTimersByTime(1))
  expect(browserWindow.scrollTo).toHaveBeenCalledWith(0, 936)
  expect(observer.result.current).toBe(false)
})

it('releases the visibility subscription on rejection and does not scroll a different route on exit', async () => {
  const requestFullscreen = jest
    .fn(async () => {})
    .mockRejectedValueOnce(new Error('Fullscreen denied'))
  const {player, observer, changeFullscreen} = mountPlayer(requestFullscreen)
  await act(async () => player.result.current[1]())
  expect(observer.result.current).toBe(false)

  act(() => player.result.current[1]())
  expect(requestFullscreen).toHaveBeenCalledTimes(2)
  expect(observer.result.current).toBe(true)
  changeFullscreen(true)
  browserWindow.location.href = 'https://example.test/other'
  changeFullscreen(false)
  act(() => jest.advanceTimersByTime(100))
  expect(browserWindow.scrollTo).not.toHaveBeenCalled()
  expect(observer.result.current).toBe(false)
})

it('keeps the actual near-screen player mounted when an already queued callback arrives during entry', () => {
  const callbacks: IntersectionObserverCallback[] = []
  const Observer = jest.fn((callback: IntersectionObserverCallback) => {
    callbacks.push(callback)
    return {observe: jest.fn(), disconnect: jest.fn()}
  })
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IntersectionObserver',
  )
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    value: Observer,
  })
  try {
    const screen = render(
      <ViewportObserver sendPosition={jest.fn()} isAnyViewActive>
        <OnlyNearScreen>
          <Text>player</Text>
        </OnlyNearScreen>
      </ViewportObserver>,
      {createNodeMock: () => ({})},
    )
    const callback = callbacks[0]
    expect(callback).toBeDefined()
    const notify = (visible: boolean, observerCallback = callback) =>
      observerCallback(
        [
          {
            isIntersecting: visible,
            boundingClientRect: {y: 0, height: 180},
          } as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver,
      )
    act(() => notify(true))
    expect(screen.getByText('player')).toBeTruthy()
    const {player, changeFullscreen} = mountPlayer(async () => {})
    act(() => {
      player.result.current[1]()
      notify(false)
    })
    expect(screen.getByText('player')).toBeTruthy()
    changeFullscreen(true)
    changeFullscreen(false)
    act(() => jest.advanceTimersByTime(100))
    const resumed = callbacks.at(-1)
    expect(resumed).toBeDefined()
    expect(resumed).not.toBe(callback)
    act(() => notify(false, resumed))
    expect(screen.queryByText('player')).toBeNull()
  } finally {
    if (descriptor)
      Object.defineProperty(globalThis, 'IntersectionObserver', descriptor)
    else Reflect.deleteProperty(globalThis, 'IntersectionObserver')
  }
})
