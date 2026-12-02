import {act, renderHook} from '@testing-library/react-native'

import * as BandwidthEstimate from './bandwidth-estimate'
import {useBskyHls} from './useBskyHls'
import {
  HLSFatalError,
  HLSUnsupportedError,
  VideoNotFoundError,
} from './VideoEmbedInnerWeb.shared'

type Listener = (...args: unknown[]) => void
type MockPlayer = {
  options: Record<string, unknown>
  listeners: Map<string, Listener>
  setBufferAhead: jest.Mock
  setSubtitles: jest.Mock
  destroy: jest.Mock
}

const mockPlayers: MockPlayer[] = []
let mockEstimate: number | undefined

class MockHlsError extends Error {
  detail: string
  status?: number
  diagnostics = {}
  constructor(detail: string, status?: number) {
    super(detail)
    this.detail = detail
    this.status = status
  }
}
class MockVideoNotFoundError extends MockHlsError {
  constructor() {
    super('manifestLoadError', 404)
  }
}
class MockHlsUnsupportedError extends MockHlsError {
  constructor() {
    super('unsupported')
  }
}

jest.mock('./bandwidth-estimate', () => ({get: jest.fn(), set: jest.fn()}))
jest.mock('@bsky.app/hls', () => ({
  HlsError: MockHlsError,
  VideoNotFoundError: MockVideoNotFoundError,
  HlsUnsupportedError: MockHlsUnsupportedError,
  getBandwidthEstimate: () => mockEstimate,
  setBandwidthEstimate: (value: number) => {
    mockEstimate = value
  },
  createHlsPlayer: (_video: unknown, options: Record<string, unknown>) => {
    const listeners = new Map<string, Listener>()
    const player: MockPlayer = {
      options,
      listeners,
      setBufferAhead: jest.fn(),
      setSubtitles: jest.fn(),
      destroy: jest.fn(),
    }
    mockPlayers.push(player)
    return {
      ...player,
      on(event: string, listener: Listener) {
        listeners.set(event, listener)
        return () => {}
      },
    }
  },
}))

function player() {
  const p = mockPlayers.at(-1)
  if (!p) throw new Error('no player created')
  return p
}

function emit(event: string, ...args: unknown[]) {
  const listener = player().listeners.get(event)
  if (!listener) throw new Error(`no ${event} listener`)
  act(() => listener(...args))
}

function setup(enabled = true) {
  const video = {
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    error: null,
    readyState: 0,
    networkState: 0,
    currentTime: 0,
    paused: true,
    ended: false,
    seeking: false,
  }
  const setError = jest.fn<void, [Error | null]>()
  const setHasSubtitleTrack = jest.fn<void, [boolean]>()
  const setLoading = jest.fn<void, [boolean]>()
  const hook = renderHook(() =>
    useBskyHls({
      enabled,
      playlist: 'https://video.example/playlist.m3u8',
      videoRef: {current: video as unknown as HTMLVideoElement},
      startTime: 3,
      setError,
      setHasSubtitleTrack,
      setLoading,
      updateCuePositions: () => {},
    }),
  )
  const lastError = () => setError.mock.calls.at(-1)?.[0]
  return {hook, lastError, setHasSubtitleTrack, setLoading}
}

beforeAll(() => {
  Object.defineProperty(globalThis, 'document', {
    value: {visibilityState: 'visible'},
    configurable: true,
  })
})

beforeEach(() => {
  mockPlayers.length = 0
  mockEstimate = undefined
  jest.mocked(BandwidthEstimate.get).mockReset()
  jest.mocked(BandwidthEstimate.set).mockReset()
})

it('does nothing when disabled', () => {
  setup(false)
  expect(mockPlayers).toHaveLength(0)
})

it('creates a looping player that resumes from the start time', () => {
  const {hook} = setup()
  expect(player().options).toMatchObject({
    src: 'https://video.example/playlist.m3u8',
    loop: true,
    startTime: 3,
    bufferAhead: 10,
    subtitles: false,
  })
  expect(hook.result.current.loop).toBe(true)
  hook.unmount()
  expect(player().destroy).toHaveBeenCalledTimes(1)
})

it('carries over the bandwidth estimate in both directions', () => {
  jest.mocked(BandwidthEstimate.get).mockReturnValue(2e6)
  setup()
  expect(mockEstimate).toBe(2e6)
  mockEstimate = 3e6
  emit('segment')
  expect(BandwidthEstimate.set).toHaveBeenCalledWith(3e6)
})

it('reports whether there is an audio track', () => {
  const {hook} = setup()
  expect(hook.result.current.hasAudio).toBeUndefined()
  emit('audio', false)
  expect(hook.result.current.hasAudio).toBe(false)
})

it('forwards loading and subtitle availability', () => {
  const {setLoading, setHasSubtitleTrack} = setup()
  emit('loading', true)
  expect(setLoading).toHaveBeenCalledWith(true)
  emit('subtitles', [{name: 'en'}])
  expect(setHasSubtitleTrack).toHaveBeenCalledWith(true)
})

it('passes buffer and subtitle settings through to the player', () => {
  const {hook} = setup()
  hook.result.current.setBufferAhead(30)
  hook.result.current.setSubtitles(true)
  expect(player().setBufferAhead).toHaveBeenCalledWith(30)
  expect(player().setSubtitles).toHaveBeenCalledWith(true)
})

it('maps player errors onto the app error classes', () => {
  const {lastError} = setup()

  emit('error', new MockVideoNotFoundError())
  expect(lastError()).toBeInstanceOf(VideoNotFoundError)

  emit('error', new MockHlsUnsupportedError())
  expect(lastError()).toBeInstanceOf(HLSUnsupportedError)

  emit('error', new MockHlsError('fragLoadError', 503))
  const fatal = lastError()
  if (!(fatal instanceof HLSFatalError)) throw new Error('expected fatal')
  expect(fatal.detail).toBe('fragLoadError')
  expect(fatal.type).toBe('networkError')
  expect(fatal.diagnostics).toMatchObject({
    player: 'bsky-hls',
    hlsError: {detail: 'fragLoadError', status: 503},
  })

  emit('error', new MockHlsError('bufferAppendError'))
  const media = lastError()
  if (!(media instanceof HLSFatalError)) throw new Error('expected fatal')
  expect(media.type).toBe('mediaError')
})
