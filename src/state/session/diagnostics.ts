import {Platform} from 'react-native'

import {Sentry} from '#/logger/sentry/lib'
import {getDeviceId} from '#/analytics/identifiers/device'

type DiagnosticState = {status?: number; reported: boolean}

/** Session facts only, without account identifiers, credentials or token hashes. */
export type SessionFailureContext = {
  phase: 'initialization' | 'active'
  matchesCurrentSnapshot?: boolean
  /** Native persisted state is an in-memory cache, not a confirmed disk read. */
  matchesPersistedSnapshot?: boolean
}

const states = new WeakMap<object, DiagnosticState>()
let reportsSent = 0

/** Keep only the last refresh rejection's HTTP status, without reading its body. */
export function createSessionDiagnostics(fetch: typeof globalThis.fetch) {
  const state: DiagnosticState = {reported: false}
  const diagnosticFetch: typeof globalThis.fetch = (input, init) => {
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
    state.status = undefined
    return fetch(input, init).then(response => {
      state.status = response.ok ? undefined : response.status
      return response
    })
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
    const extra = {
      phase: context.phase,
      matchesCurrentSnapshot: context.matchesCurrentSnapshot,
      matchesPersistedSnapshot: context.matchesPersistedSnapshot,
      status: state.status,
    }
    Sentry.withScope(scope => {
      // Retain the originating scope and client after the auth hook returns.
      queueMicrotask(() => {
        try {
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
            },
          }))
          scope.setFingerprint(['session-authentication-lost', extra.phase])
          scope.setUser({id: getDeviceId()})
          scope.setTags({
            session_diagnostic: 'true',
            session_phase: extra.phase,
            platform: Platform.OS,
          })
          scope.setExtras(extra)
          scope.captureMessage('Session authentication lost', 'warning')
        } catch {
          // Deferred reporting must not surface an unhandled error.
        }
      })
    })
  } catch {
    // Diagnostics cannot prevent session recovery, logout or startup.
  }
}
