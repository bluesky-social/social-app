import {Platform} from 'react-native'
import {z} from 'zod'

import {Sentry} from '#/logger/sentry/lib'
import {getDeviceId} from '#/analytics/identifiers/device'

type RefreshFailure = {
  status: number
  error?: 'InvalidToken' | 'ExpiredToken' | 'AccountTakedown' | 'other'
  revoked?: boolean
}
type DiagnosticState = {failure?: RefreshFailure; reported: boolean}

/** Session facts only, without account identifiers, credentials or token hashes. */
export type SessionFailureContext = {
  phase: 'initialization' | 'active'
  matchesCurrentSnapshot?: boolean
  /** Native persisted state is an in-memory cache, not a confirmed disk read. */
  matchesPersistedSnapshot?: boolean
}

const states = new WeakMap<object, DiagnosticState>()
let reportsSent = 0
const failureSchema = z.object({
  error: z
    .enum(['InvalidToken', 'ExpiredToken', 'AccountTakedown', 'other'])
    .catch('other'),
  message: z.string().optional(),
})

/** Keep only the last refresh rejection for this session, until it is discarded. */
export function createSessionDiagnostics(fetch: typeof globalThis.fetch) {
  const state: DiagnosticState = {reported: false}
  const diagnosticFetch: typeof globalThis.fetch = async (input, init) => {
    let url: URL
    try {
      url = new URL(
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
      )
    } catch {
      return fetch(input, init)
    }
    if (url.pathname !== '/xrpc/com.atproto.server.refreshSession') {
      return fetch(input, init)
    }
    state.failure = undefined
    const response = await fetch(input, init)
    if (!response.ok) {
      state.failure = {status: response.status}
      try {
        const body: unknown = await response.clone().json()
        const parsed = failureSchema.safeParse(body)
        if (parsed.success) {
          state.failure.error = parsed.data.error
          state.failure.revoked =
            parsed.data.message === 'Token has been revoked'
        }
      } catch {
        // The SDK still receives the original response, including non-JSON errors.
      }
    }
    return response
  }
  const diagnostics = {
    fetch: diagnosticFetch,
    bind(bundle: object) {
      states.set(bundle, state)
    },
  }
  // Initialization may reject before the bundle exists or its hooks are armed.
  states.set(diagnostics, state)
  return diagnostics
}

/**
 * One explicit, credential-free report per failed session, at most five per
 * process. Normal capture preserves SDK processing, beforeSend and error
 * sampling. A scoped processor limits this report to its diagnostic fields.
 */
export function reportSessionFailure(
  scope: object,
  context: SessionFailureContext,
) {
  try {
    const state = states.get(scope)
    if (!state || state.reported || reportsSent >= 5) return
    const client = Sentry.getClient()
    if (!client || client.getOptions().enabled === false) return
    state.reported = true
    reportsSent++
    Sentry.withScope(scope => {
      /*
       * Normal capture merges ambient data before running scope processors.
       * Keep only diagnostic fields, honoring any earlier processor's removals
       * or redactions. beforeSend still runs afterward.
       */
      scope.addEventProcessor(event => ({
        event_id: event.event_id,
        timestamp: event.timestamp,
        platform: event.platform,
        level: event.level,
        message: event.message,
        fingerprint: event.fingerprint,
        release: event.release,
        dist: event.dist,
        environment: event.environment,
        user: event.user?.id ? {id: event.user.id} : undefined,
        tags: {
          session_diagnostic: event.tags?.session_diagnostic,
          session_phase: event.tags?.session_phase,
          platform: event.tags?.platform,
        },
        extra: {
          phase: event.extra?.phase,
          matchesCurrentSnapshot: event.extra?.matchesCurrentSnapshot,
          matchesPersistedSnapshot: event.extra?.matchesPersistedSnapshot,
          status: event.extra?.status,
          error: event.extra?.error,
          revoked: event.extra?.revoked,
        },
      }))
      Sentry.captureMessage('Session authentication lost', {
        level: 'warning',
        fingerprint: ['session-authentication-lost', context.phase],
        user: {id: getDeviceId()},
        tags: {
          session_diagnostic: 'true',
          session_phase: context.phase,
          platform: Platform.OS,
        },
        extra: {
          phase: context.phase,
          matchesCurrentSnapshot: context.matchesCurrentSnapshot,
          matchesPersistedSnapshot: context.matchesPersistedSnapshot,
          status: state.failure?.status,
          error: state.failure?.error,
          revoked: state.failure?.revoked,
        },
      })
    })
  } catch {
    // Diagnostics cannot prevent session recovery, logout or startup.
  }
}
