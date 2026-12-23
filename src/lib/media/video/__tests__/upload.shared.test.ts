import {type Client, XrpcFetchError, XrpcResponseError} from '@atproto/lex'
import {type I18n} from '@lingui/core'

import {UploadLimitError} from '#/lib/media/video/errors'
import {com} from '#/lexicons'
import {
  getServiceAuthToken,
  getVideoUploadLimits,
  SERVICE_AUTH_TTL_SEC,
  serviceAuthExp,
} from '../upload.shared'

function createClient() {
  const call = jest.fn().mockResolvedValue({token: 'token'})
  return {client: {call} as unknown as Client, call}
}

describe('serviceAuthExp', () => {
  it('returns an integer even when the clock has sub-second precision', () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_500)
    expect(serviceAuthExp()).toBe(1_700_000_000 + SERVICE_AUTH_TTL_SEC)
    expect(Number.isInteger(serviceAuthExp())).toBe(true)
  })

  it('accepts a custom ttl and keeps the result integral', () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_999)
    expect(serviceAuthExp(90.7)).toBe(1_700_000_090)
  })
})

describe('getServiceAuthToken', () => {
  it('floors a fractional exp before sending it', async () => {
    const {client, call} = createClient()
    await getServiceAuthToken({
      client,
      aud: 'did:web:video.bsky.app',
      lxm: 'com.atproto.repo.uploadBlob',
      exp: 1_700_001_800.5,
    })
    expect(call).toHaveBeenCalledWith(com.atproto.server.getServiceAuth, {
      aud: 'did:web:video.bsky.app',
      lxm: 'com.atproto.repo.uploadBlob',
      exp: 1_700_001_800,
    })
  })

  it('leaves exp undefined when the caller omits it', async () => {
    const {client, call} = createClient()
    await getServiceAuthToken({
      client,
      aud: 'did:web:video.bsky.app',
      lxm: 'app.bsky.video.getUploadLimits',
    })
    expect(call).toHaveBeenCalledWith(com.atproto.server.getServiceAuth, {
      aud: 'did:web:video.bsky.app',
      lxm: 'app.bsky.video.getUploadLimits',
      exp: undefined,
    })
  })

  it('rejects a non-finite exp rather than sending NaN', async () => {
    const {client, call} = createClient()
    await expect(
      getServiceAuthToken({
        client,
        aud: 'did:web:video.bsky.app',
        lxm: 'com.atproto.repo.uploadBlob',
        exp: NaN,
      }),
    ).rejects.toThrow('Invalid service auth exp')
    expect(call).not.toHaveBeenCalled()
  })
})

describe('getVideoUploadLimits', () => {
  const i18n = {_: () => 'Generic limit message'} as unknown as I18n

  /* Answers the video service request with a real response for lex to parse. */
  function mockVideoService(response: () => Response | Promise<Response>) {
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () => response())
  }

  function json(status: number, body: unknown) {
    return new Response(JSON.stringify(body), {
      status,
      headers: {'content-type': 'application/json'},
    })
  }

  async function getError() {
    const {client} = createClient()
    return getVideoUploadLimits(client, i18n).then(
      () => {
        throw new Error('Expected getVideoUploadLimits to reject')
      },
      (e: unknown) => e,
    )
  }

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('resolves when the user can upload', async () => {
    mockVideoService(() => json(200, {canUpload: true}))
    const {client} = createClient()
    await expect(getVideoUploadLimits(client, i18n)).resolves.toBeUndefined()
  })

  it('surfaces the server message for a limit response', async () => {
    mockVideoService(() =>
      json(401, {
        canUpload: false,
        error: 'daily_vid_limit_exceeded',
        message: 'User has exceeded daily upload videos limit',
      }),
    )
    const error = await getError()
    expect(error).toBeInstanceOf(UploadLimitError)
    expect((error as Error).message).toBe(
      'User has exceeded daily upload videos limit',
    )
  })

  it('falls back to generic copy for a limit response without a message', async () => {
    mockVideoService(() =>
      json(401, {canUpload: false, error: 'email_check_failed'}),
    )
    const error = await getError()
    expect(error).toBeInstanceOf(UploadLimitError)
    expect((error as Error).message).toBe('Generic limit message')
  })

  it('does not treat a server error as a limit', async () => {
    /* 501 is not retryable, so this guards against keying off shouldRetry. */
    mockVideoService(() =>
      json(501, {error: 'MethodNotImplemented', message: 'Not Implemented'}),
    )
    const error = await getError()
    expect(error).not.toBeInstanceOf(UploadLimitError)
    expect(error).toBeInstanceOf(XrpcResponseError)
  })

  it.each([
    [
      'a video service auth failure',
      {canUpload: false, error: 'invalid_token'},
    ],
    ['a 401 without canUpload', {error: 'AuthenticationRequired'}],
  ])('does not treat %s as a limit', async (_name, body) => {
    mockVideoService(() => json(401, body))
    const error = await getError()
    expect(error).not.toBeInstanceOf(UploadLimitError)
    expect(error).toBeInstanceOf(XrpcResponseError)
  })

  it('does not treat a network failure as a limit', async () => {
    mockVideoService(() => {
      throw new TypeError('Network request failed')
    })
    const error = await getError()
    expect(error).not.toBeInstanceOf(UploadLimitError)
    expect(error).toBeInstanceOf(XrpcFetchError)
  })
})
