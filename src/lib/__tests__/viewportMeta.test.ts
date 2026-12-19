import {beforeAll, describe, expect, it} from '@jest/globals'

import {overrideViewportMeta} from '#/lib/viewportMeta'

const BASE = 'width=device-width, initial-scale=1, viewport-fit=cover'

class FakeMetaElement {
  content = BASE
}
const meta = new FakeMetaElement()

beforeAll(() => {
  Object.assign(globalThis, {
    HTMLMetaElement: FakeMetaElement,
    document: {querySelector: () => meta},
  })
})

describe('overrideViewportMeta', () => {
  it('adds a directive and restores the original content', () => {
    const release = overrideViewportMeta({
      'interactive-widget': 'resizes-content',
    })
    expect(meta.content).toBe(`${BASE}, interactive-widget=resizes-content`)
    release()
    expect(meta.content).toBe(BASE)
  })

  it('replaces an existing directive in place', () => {
    const release = overrideViewportMeta({'initial-scale': '2'})
    expect(meta.content).toBe(
      'width=device-width, initial-scale=2, viewport-fit=cover',
    )
    release()
    expect(meta.content).toBe(BASE)
  })

  it('keeps other overrides when one is released out of order', () => {
    const releaseWidget = overrideViewportMeta({
      'interactive-widget': 'resizes-content',
    })
    const releaseZoom = overrideViewportMeta({'maximum-scale': '1'})
    releaseWidget()
    expect(meta.content).toBe(`${BASE}, maximum-scale=1`)
    releaseZoom()
    expect(meta.content).toBe(BASE)
  })

  it('tracks each call separately, even with the same object', () => {
    const directives = {'maximum-scale': '1'}
    const releaseA = overrideViewportMeta(directives)
    const releaseB = overrideViewportMeta(directives)
    releaseA()
    releaseA()
    expect(meta.content).toBe(`${BASE}, maximum-scale=1`)
    releaseB()
    expect(meta.content).toBe(BASE)
  })
})
