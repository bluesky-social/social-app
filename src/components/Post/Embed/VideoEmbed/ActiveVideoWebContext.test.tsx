import {act, render} from '@testing-library/react-native'

import {Provider, useActiveVideoWeb} from './ActiveVideoWebContext'

jest.mock('#/env', () => ({IS_WEB: true, IS_NATIVE: false}))

type Handle = ReturnType<typeof useActiveVideoWeb>

function Video({onRender}: {onRender: (handle: Handle) => void}) {
  onRender(useActiveVideoWeb())
  return null
}

it('lets another video become active after the active one unmounts', () => {
  let first: Handle | undefined
  let second: Handle | undefined
  const screen = render(
    <Provider>
      <Video key="first" onRender={h => (first = h)} />
      <Video key="second" onRender={h => (second = h)} />
    </Provider>,
  )

  // A manually started video keeps the slot while it's on screen.
  act(() => first!.setActive())
  act(() => second!.sendPosition(300))
  expect(first!.active).toBe(true)
  expect(second!.active).toBe(false)

  // Unmounted without reporting that it left the screen, e.g. virtualized away.
  screen.rerender(
    <Provider>
      <Video key="second" onRender={h => (second = h)} />
    </Provider>,
  )
  expect(second!.currentActiveView).toBe(null)

  act(() => second!.sendPosition(2000))
  expect(second!.active).toBe(true)
})
