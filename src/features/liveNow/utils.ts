import {type I18n} from '@lingui/core'
import {plural} from '@lingui/core/macro'

import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

/**
 * Validates a raw status record and returns the typed record, or null if the
 * value is not a valid `app.bsky.actor.status` record.
 */
export function getValidLiveStatusRecord(
  statusRecord: unknown,
): app.bsky.actor.status.Main | null {
  if (!bsky.matches(app.bsky.actor.status, statusRecord)) return null
  return statusRecord
}

/**
 * Extracts the external link URI from a status record, if present. Returns an
 * empty string when the record is invalid or has no external embed.
 */
export function getLiveLinkFromStatusRecord(statusRecord: unknown): string {
  const record = getValidLiveStatusRecord(statusRecord)
  if (!record) return ''
  if (!bsky.isType(app.bsky.embed.external.main, record.embed)) return ''
  return record.embed.external.uri
}

export function displayDuration(i18n: I18n, durationInMinutes: number) {
  const roundedDurationInMinutes = Math.round(durationInMinutes)
  const hours = Math.floor(roundedDurationInMinutes / 60)
  const minutes = roundedDurationInMinutes % 60
  const minutesString = i18n._(
    plural(minutes, {one: '# minute', other: '# minutes'}),
  )
  return hours > 0
    ? i18n._(
        minutes > 0
          ? plural(hours, {
              one: `# hour ${minutesString}`,
              other: `# hours ${minutesString}`,
            })
          : plural(hours, {
              one: '# hour',
              other: '# hours',
            }),
      )
    : minutesString
}

const serviceUrlToNameMap: Record<string, string> = {
  'twitch.tv': 'Twitch',
  'youtube.com': 'YouTube',
  'nba.com': 'NBA',
  'nba.smart.link': 'nba.smart.link',
  'espn.com': 'ESPN',
  'stream.place': 'Streamplace',
  'skylight.social': 'Skylight',
  'bluecast.app': 'Bluecast',
  'substack.com': 'Substack',
  'beehiiv.com': 'Beehiiv',
}

export function getLiveServiceNames(domains: Set<string>) {
  const names = Array.from(
    new Set(Array.from(domains.values()).map(d => serviceUrlToNameMap[d] || d)),
  )
  return {
    names,
    formatted: names.join(', '),
  }
}

export function getLiveNowHost(url: string) {
  return new URL(url).hostname.replace(/\.$/, '')
}

/**
 * Whether `host` is one of `allowedHosts` or a subdomain of one.
 *
 * Matching on label suffixes rather than the registrable domain keeps a Public
 * Suffix List out of this render path, and lets the allowlist hold hosts below
 * a registrable domain (e.g. `nba.smart.link`).
 */
export function isAllowedLiveNowHost(host: string, allowedHosts: Set<string>) {
  let candidate = host
  while (true) {
    if (allowedHosts.has(candidate)) return true
    const dot = candidate.indexOf('.')
    if (dot === -1) return false
    candidate = candidate.slice(dot + 1)
  }
}

/**
 * Whether a live status has not yet expired.
 *
 * Called per post, per render while scrolling, so this stays on primitives -
 * `parseISO` plus two `Date` objects showed up in the scroll profile.
 * `Date.parse` returns `NaN` for an unparseable value and `NaN > n` is `false`,
 * which is the same "not active" answer the date-fns version gave.
 */
export function isStatusStillActive(timeStr: string | undefined) {
  if (!timeStr) return false
  return Date.parse(timeStr) > Date.now()
}
