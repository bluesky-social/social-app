import {AbortError} from '#/lib/async/cancelable'
import {createLexClient} from '#/lib/lexClient'
import {uploadBlob as uploadBlobNative} from '../upload-blob'
import {uploadBlob as uploadBlobWeb} from '../upload-blob.web'

describe.each([
  ['native', uploadBlobNative],
  ['web', uploadBlobWeb],
])('%s uploadBlob', (_platform, uploadBlob) => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  /*
   * Every fetch hangs until aborted, so a data URL is aborted while its
   * source is read and a Blob while it uploads.
   */
  it.each([
    ['a Blob', new Blob(['x'], {type: 'image/png'})],
    ['a data URL', 'data:image/png;base64,eA=='],
  ])(
    'rejects with an AbortError when %s is aborted in flight',
    async (_name, input) => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(
        (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(Object.assign(new Error('Aborted'), {name: 'AbortError'})),
            )
          }),
      )
      const client = createLexClient({service: 'https://pds.example'})
      const controller = new AbortController()

      const upload = uploadBlob(client, input, 'image/png', controller.signal)
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(fetchSpy).toHaveBeenCalled()
      controller.abort()

      await expect(upload).rejects.toBeInstanceOf(AbortError)
    },
  )
})
