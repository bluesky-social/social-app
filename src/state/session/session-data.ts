import {
  extractPdsEndpoint,
  type SessionData,
} from '@atproto/lex-password-session'
import {jwtDecode} from 'jwt-decode'

import {BSKY_SERVICE} from '#/lib/constants'
import {isJwtExpired} from '#/lib/jwt'
import {canParseUrl} from '#/lib/strings/url-helpers'
import {hasProp} from '#/lib/type-guards'
import {type SessionAccount} from './types'

/** Whether an access token was issued for a queued (waitlisted) signup. */
export function isSignupQueued(accessJwt: string | undefined) {
  if (accessJwt) {
    const sessData = jwtDecode(accessJwt)
    return (
      hasProp(sessData, 'scope') &&
      sessData.scope === 'com.atproto.signupQueued'
    )
  }
  return false
}

/**
 * Convert live `PasswordSession` session data into the persisted
 * `SessionAccount` snapshot.
 *
 * The object literal's field order is load-bearing: the reducer's
 * `JSON.stringify` fast path and the session test snapshots depend on
 * byte-stable serialization. `service` and `pdsUrl` are normalized through
 * `new URL().toString()` for a stable trailing slash.
 *
 * `pdsUrl` comes from the DID document or a pre-refresh stored value (dropped
 * if malformed). It does not fall back to the login service.
 */
export function sessionDataToSessionAccount(
  session: SessionData | null | undefined,
  service: string,
  storedPdsUrl?: string,
): SessionAccount | undefined {
  if (!session) {
    return undefined
  }
  const normalizedService = new URL(service).toString()
  const pdsUrl =
    extractPdsEndpoint(session.didDoc) ??
    (storedPdsUrl && canParseUrl(storedPdsUrl) ? storedPdsUrl : undefined)
  return {
    service: normalizedService,
    did: session.did,
    handle: session.handle,
    email: session.email,
    emailConfirmed: session.emailConfirmed || false,
    emailAuthFactor: session.emailAuthFactor || false,
    refreshJwt: session.refreshJwt,
    accessJwt: session.accessJwt,
    signupQueued: isSignupQueued(session.accessJwt),
    active: session.active,
    status: session.status,
    pdsUrl: pdsUrl ? new URL(pdsUrl).toString() : undefined,
    isSelfHosted: !normalizedService.startsWith(BSKY_SERVICE),
  }
}

/** Convert a persisted account into data suitable for `PasswordSession`. */
export function sessionAccountToSessionData(
  account: SessionAccount,
): SessionData {
  return {
    accessJwt: account.accessJwt ?? '',
    active: account.active ?? true,
    did: account.did,
    email: account.email,
    emailAuthFactor: account.emailAuthFactor,
    emailConfirmed: account.emailConfirmed,
    handle: account.handle as SessionData['handle'],
    refreshJwt: account.refreshJwt ?? '',
    status: account.status,
    service: account.service,
  }
}

/**
 * Seed session data with a minimal DID document pointing at the stored PDS, so
 * requests resolve against that PDS while auth and refresh stay with the
 * session's login service.
 *
 * This exists for the pre-didDoc window. `PasswordSession` resolves each request
 * against `extractPdsEndpoint(didDoc) ?? service`, so before a refresh has
 * delivered a didDoc it falls back to the login service - which for an entryway
 * account (`service: bsky.social`, PDS elsewhere) is the wrong host. The
 * synchronous resume fast path makes no network request at all, so that window
 * covers every request of a cold start until something triggers a refresh.
 *
 * The session only attaches credentials to requests for the origin it resolves
 * itself (lex-password-session 0.4+ forwards absolute URLs to any other origin
 * without them), so the routing has to live in the session data rather than in
 * a wrapper that absolutizes request URLs. The next refresh replaces the seeded
 * document with the real one, so a PDS move is picked up as soon as one lands.
 * If the server returns no didDoc at all, the seeded one is dropped too and the
 * session falls back to its login service until the next cold start.
 *
 * A stored url that is missing or malformed (legacy writes, corruption) is
 * ignored, leaving the session to route against its own service.
 */
export function routeSessionDataToPds(
  data: SessionData,
  pdsUrl: string | undefined,
): SessionData {
  if (data.didDoc || !pdsUrl || !canParseUrl(pdsUrl)) {
    return data
  }
  return {
    ...data,
    didDoc: {
      id: data.did,
      service: [
        {
          id: '#atproto_pds',
          type: 'AtprotoPersonalDataServer',
          serviceEndpoint: pdsUrl,
        },
      ],
    },
  }
}

export function isSessionExpired(account: SessionAccount) {
  return account.accessJwt ? isJwtExpired(account.accessJwt) : true
}
