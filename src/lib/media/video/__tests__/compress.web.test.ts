import {AbortError} from '#/lib/async/cancelable'
import {hasWebCodecs} from '#/view/com/composer/videos/metadata'
import {compressVideo} from '../compress.web'
import {loadMediaBunny} from '../mediabunny'

jest.mock('#/view/com/composer/videos/metadata', () => ({
  hasWebCodecs: jest.fn(),
}))
jest.mock('../mediabunny', () => ({loadMediaBunny: jest.fn()}))
jest.mock('../constants', () => ({
  ...jest.requireActual('../constants'),
  COMPRESSION_MIN_SIZE_BYTES: 1,
}))

const asset = {
  uri: 'blob:video',
  file: new File(['source'], 'test.mov', {type: 'video/quicktime'}),
  width: 320,
  height: 180,
}

beforeEach(() => jest.resetAllMocks())

it('uploads the original when the browser lacks WebCodecs and throwIfAborted', async () => {
  jest.mocked(hasWebCodecs).mockReturnValue(false)
  const {signal} = new AbortController()
  Object.defineProperty(signal, 'throwIfAborted', {value: undefined})

  await expect(compressVideo(asset, {signal})).resolves.toMatchObject({
    size: asset.file.size,
    mimeType: asset.file.type,
    passthroughReason: 'no-webcodecs',
  })
})

it('rejects cancellation with the app AbortError', async () => {
  const controller = new AbortController()
  controller.abort('removed')

  await expect(
    compressVideo(asset, {signal: controller.signal}),
  ).rejects.toBeInstanceOf(AbortError)
})

it('tries MP4 with Opus when the AAC encoder fails to start', async () => {
  jest.mocked(hasWebCodecs).mockReturnValue(true)
  const bytes = new ArrayBuffer(2)
  const mediaBunny = {
    INPUT_FORMATS: [],
    BlobSource: jest.fn(),
    Input: jest.fn(() => ({
      getPrimaryVideoTrack: () =>
        Promise.resolve({
          id: 1,
          displayWidth: asset.width,
          displayHeight: asset.height,
        }),
      getPrimaryAudioTrack: () =>
        Promise.resolve({id: 2, getCodec: () => Promise.resolve('pcm-s16')}),
      dispose: jest.fn(),
    })),
    BufferTarget: jest.fn(() => ({buffer: null})),
    Output: jest.fn(options => options),
    Mp4OutputFormat: jest.fn(() => ({mimeType: 'video/mp4'})),
    WebMOutputFormat: jest.fn(() => ({mimeType: 'video/webm'})),
    canEncodeVideo: (codec: string) => Promise.resolve(codec === 'avc'),
    Conversion: {
      init: ({
        audio,
        output,
      }: {
        audio: {codec: string}
        output: {target: {buffer: ArrayBuffer | null}}
      }) =>
        Promise.resolve({
          isValid: true,
          discardedTracks: [],
          execute: () => {
            if (audio.codec !== 'opus') {
              return Promise.reject(new Error('AAC encoder failed'))
            }
            output.target.buffer = bytes
            return Promise.resolve()
          },
        }),
    },
  } as unknown as Awaited<ReturnType<typeof loadMediaBunny>>
  jest.mocked(loadMediaBunny).mockResolvedValue(mediaBunny)

  await expect(compressVideo(asset)).resolves.toEqual({
    uri: asset.uri,
    size: bytes.byteLength,
    bytes,
    mimeType: 'video/mp4',
  })
})
