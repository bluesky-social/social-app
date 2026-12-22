import {type Client, XrpcResponseError} from '@atproto/lex'
import {type NsidString} from '@atproto/syntax'
import {type I18n} from '@lingui/core'
import {msg} from '@lingui/core/macro'

import {VIDEO_SERVICE_DID} from '#/lib/constants'
import {UploadLimitError} from '#/lib/media/video/errors'
import {getServiceAuthAudFromUrl} from '#/lib/strings/url-helpers'
import {app, com} from '#/lexicons'
import {createVideoServiceClient} from './util'

export async function getServiceAuthToken({
  client,
  dispatchUrl,
  aud,
  lxm,
  exp,
}: {
  client: Client
  /**
   * The account's dispatch URL (the old `agent.dispatchUrl`: its PDS, falling
   * back to the account service). Only needed when `aud` is omitted, so the
   * default audience can be derived from the PDS host. A lex {@link Client} does
   * not expose this - it resolves the PDS per request internally - so the caller,
   * which holds the session, passes it in.
   */
  dispatchUrl?: string | URL
  aud?: string
  lxm: NsidString
  /**
   * Unix timestamp in *seconds* at which the token expires. Fractional values
   * are floored - see {@link toIntegerExp}. Defaults to the server's own
   * short expiry when omitted.
   */
  exp?: number
}) {
  let resolvedAud = aud
  if (!resolvedAud) {
    if (!dispatchUrl) {
      throw new Error('Missing service auth audience: no aud or dispatchUrl')
    }
    const pdsAud = getServiceAuthAudFromUrl(dispatchUrl)
    if (!pdsAud) {
      throw new Error('Agent does not have a PDS URL')
    }
    resolvedAud = pdsAud
  }
  const {token} = await client.call(com.atproto.server.getServiceAuth, {
    aud: resolvedAud,
    lxm,
    exp: exp === undefined ? undefined : toIntegerExp(exp),
  })
  return token
}

/**
 * Default lifetime for the video upload service auth token. Long enough to
 * cover a slow upload of a large file, short enough to limit the damage if the
 * token leaks.
 */
export const SERVICE_AUTH_TTL_SEC = 60 * 30

/**
 * Build a service auth `exp` claim `ttlSec` seconds from now.
 *
 * Always use this instead of hand-rolling the arithmetic: `Date.now()` is in
 * milliseconds, and dividing by 1000 without flooring yields a fractional
 * timestamp that the endpoint rejects.
 */
export function serviceAuthExp(ttlSec: number = SERVICE_AUTH_TTL_SEC) {
  return Math.floor(Date.now() / 1000) + Math.floor(ttlSec)
}

/**
 * The lexicon types `exp` as an integer and it is serialized straight into the
 * query string, so a fractional value fails validation and the upload dies
 * before it starts. Floor here, at the single chokepoint every caller goes
 * through, so a call site that forgets to cannot reintroduce the bug.
 */
function toIntegerExp(exp: number) {
  if (!Number.isFinite(exp)) {
    throw new Error(`Invalid service auth exp: ${exp}`)
  }
  return Math.floor(exp)
}

export async function getVideoUploadLimits(client: Client, i18n: I18n) {
  const token = await getServiceAuthToken({
    client,
    lxm: 'app.bsky.video.getUploadLimits',
    aud: VIDEO_SERVICE_DID,
  })
  const videoClient = createVideoServiceClient(token)
  const limits = await videoClient
    .call(app.bsky.video.getUploadLimits)
    .catch(err => {
      if (isUploadLimitResponse(err)) {
        throw limitError(getBodyString(err.body, 'message'), i18n)
      }
      throw err
    })

  if (!limits.canUpload) {
    throw limitError(limits.message, i18n)
  }
}

function limitError(message: string | undefined, i18n: I18n) {
  return new UploadLimitError(
    message ||
      i18n._(
        msg`You have temporarily reached the limit for video uploads. Please try again later.`,
      ),
  )
}

/**
 * Error codes the video service sends for a missing or invalid service auth
 * token. They share the 401 status of real limit outcomes but are not limits.
 */
const AUTH_ERROR_CODE = /^(invalid_token|missing_identity|missing_token)\b/

/**
 * The video service answers every `canUpload: false` outcome with a 401 and
 * a `{canUpload: false, error, message}` body. Anything else - transport
 * failures, 5xx, auth failures, a 401 from elsewhere - is not a limit and must
 * propagate unchanged.
 */
function isUploadLimitResponse(err: unknown): err is XrpcResponseError {
  if (!(err instanceof XrpcResponseError) || err.status !== 401) {
    return false
  }
  const body = err.body
  if (typeof body !== 'object' || body === null || !('canUpload' in body)) {
    return false
  }
  const code = getBodyString(body, 'error')
  return body.canUpload === false && !!code && !AUTH_ERROR_CODE.test(code)
}

/**
 * Reads a string field from the raw error body. `XrpcResponseError.message`
 * falls back to a synthesized string like `email_check_failed Lexicon RPC
 * error` that is not fit for display, and `error` is replaced when the code
 * is not a valid lexicon error name.
 */
function getBodyString(body: unknown, key: 'error' | 'message') {
  if (typeof body === 'object' && body !== null && key in body) {
    const value = (body as Record<string, unknown>)[key]
    return typeof value === 'string' ? value : undefined
  }
  return undefined
}
