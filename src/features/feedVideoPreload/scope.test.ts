import {createVideoScopeController, type VideoScopeApi} from './scope'

jest.mock('@bsky.app/video', () => ({}))

function setup() {
  const api = {
    setVideoPreloadQueue: jest.fn(),
    setVideoScopeEnabled: jest.fn(),
    setVideoScopeActivationInsets: jest.fn(),
    clearVideoScope: jest.fn(),
  } satisfies VideoScopeApi
  return {api, controller: createVideoScopeController('feed', api)}
}

describe('createVideoScopeController', () => {
  it('sends the queue only when it changes', () => {
    const {api, controller} = setup()
    controller.update({queue: ['a', 'b']})
    controller.update({queue: ['a', 'b']})
    controller.update({insetTop: 0})
    expect(api.setVideoPreloadQueue.mock.calls).toEqual([['feed', ['a', 'b']]])
    controller.update({queue: ['b']})
    expect(api.setVideoPreloadQueue).toHaveBeenLastCalledWith('feed', ['b'])
  })

  it('sends nothing for state native already assumes', () => {
    const {api, controller} = setup()
    controller.update({isFocused: true, queue: [], insetTop: 0})
    expect(api.setVideoScopeEnabled).not.toHaveBeenCalled()
    expect(api.setVideoScopeActivationInsets).not.toHaveBeenCalled()
    expect(api.setVideoPreloadQueue).not.toHaveBeenCalled()
  })

  it('disables the scope and empties its queue while unfocused, backgrounded or covered', () => {
    const {api, controller} = setup()
    controller.update({queue: ['a']})

    for (const off of [
      {isFocused: false},
      {isForeground: false},
      {isCovered: true},
    ]) {
      api.setVideoPreloadQueue.mockClear()
      controller.update(off)
      expect(api.setVideoScopeEnabled).toHaveBeenLastCalledWith('feed', false)
      expect(api.setVideoPreloadQueue).toHaveBeenLastCalledWith('feed', [])

      controller.update({isFocused: true, isForeground: true, isCovered: false})
      expect(api.setVideoScopeEnabled).toHaveBeenLastCalledWith('feed', true)
      expect(api.setVideoPreloadQueue).toHaveBeenLastCalledWith('feed', ['a'])
    }
  })

  it('empties the queue but stays enabled when autoplay is disabled', () => {
    const {api, controller} = setup()
    controller.update({queue: ['a']})
    controller.update({autoplayDisabled: true})
    expect(api.setVideoPreloadQueue).toHaveBeenLastCalledWith('feed', [])
    expect(api.setVideoScopeEnabled).not.toHaveBeenCalled()
  })

  it('sends the activation insets when they change', () => {
    const {api, controller} = setup()
    controller.update({insetTop: 100})
    controller.update({insetBottom: 80})
    controller.update({insetBottom: 80})
    expect(api.setVideoScopeActivationInsets.mock.calls).toEqual([
      ['feed', {top: 100, bottom: 0}],
      ['feed', {top: 100, bottom: 80}],
    ])
  })

  it('resends everything after being cleared', () => {
    const {api, controller} = setup()
    controller.update({queue: ['a'], insetTop: 100, isCovered: true})
    controller.update({isCovered: false})
    controller.clear()
    expect(api.clearVideoScope).toHaveBeenCalledWith('feed')

    api.setVideoPreloadQueue.mockClear()
    api.setVideoScopeActivationInsets.mockClear()
    controller.update({})
    expect(api.setVideoPreloadQueue).toHaveBeenCalledWith('feed', ['a'])
    expect(api.setVideoScopeActivationInsets).toHaveBeenCalledWith('feed', {
      top: 100,
      bottom: 0,
    })
  })
})
