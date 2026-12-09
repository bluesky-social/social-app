import {beforeEach, describe, expect, it, jest} from '@jest/globals'

// IS_WEB stays false while embed-player.ts loads, which reads `window` at import
const env = {IS_WEB: false, IS_WEB_SAFARI: false}
jest.mock('#/env', () => ({
  get IS_WEB() {
    return env.IS_WEB
  },
  get IS_WEB_SAFARI() {
    return env.IS_WEB_SAFARI
  },
}))

import {
  gifVideoSources,
  parseKlipyGif,
  parseTenorGif,
} from '#/lib/strings/embed-player'

const KLIPY =
  'https://static.klipy.com/ii/abc123/73/ac/someFile.gif?hh=200&ww=300&mp4=slugMp4&webm=slugWebm'
const TENOR = 'https://media.tenor.com/abc123AAAAC/someFile.gif?hh=200&ww=300'

describe('gifVideoSources', () => {
  beforeEach(() => {
    env.IS_WEB = true
    env.IS_WEB_SAFARI = false
  })

  it('lists WebM before MP4', () => {
    expect(gifVideoSources({webm: 'a.webm', mp4: 'a.mp4'})).toEqual([
      {src: 'a.webm', type: 'video/webm'},
      {src: 'a.mp4', type: 'video/mp4'},
    ])
  })

  it('lists MP4 first on Safari', () => {
    env.IS_WEB_SAFARI = true
    expect(gifVideoSources({webm: 'a.webm', mp4: 'a.mp4'})).toEqual([
      {src: 'a.mp4', type: 'video/mp4'},
      {src: 'a.webm', type: 'video/webm'},
    ])
  })

  it('skips missing formats', () => {
    expect(gifVideoSources({mp4: 'a.mp4'})).toEqual([
      {src: 'a.mp4', type: 'video/mp4'},
    ])
  })

  it.each([
    ['KLIPY', () => parseKlipyGif(new URL(KLIPY))],
    ['Tenor', () => parseTenorGif(new URL(TENOR))],
  ])('%s gives Safari the MP4 first', (_name, parse) => {
    expect(parse()).toMatchObject({
      playerSources: [{type: 'video/webm'}, {type: 'video/mp4'}],
    })
    env.IS_WEB_SAFARI = true
    expect(parse()).toMatchObject({
      playerSources: [{type: 'video/mp4'}, {type: 'video/webm'}],
    })
  })
})
