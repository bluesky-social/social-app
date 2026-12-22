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

  it('rejects with an AbortError when an in-flight upload is aborted', async () => {
    /* A transport that never answers, so only the abort can settle it. */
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

    const upload = uploadBlob(
      client,
      new Blob(['x'], {type: 'image/png'}),
      'image/png',
      controller.signal,
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(fetchSpy).toHaveBeenCalled()
    controller.abort()

    await expect(upload).rejects.toBeInstanceOf(AbortError)
  })
})
