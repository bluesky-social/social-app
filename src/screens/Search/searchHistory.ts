import {useCallback, useSyncExternalStore} from 'react'

import {topicKey} from '#/lib/strings/topics'
import {account, type RecentSearch} from '#/storage'

// TODO(APP-4479): Remove legacy search history compatibility after launch.
const MAX_LEGACY_TERMS = 6
const MAX_LEGACY_PROFILES = 10
const MAX_RECENT_SEARCHES = 16
const HISTORY_KEYS = [
  'searchHistory',
  'searchTermHistory',
  'searchAccountHistory',
] as const

export function recentSearchKey({type, value}: RecentSearch) {
  return `${type}:${type === 'topic' ? topicKey(value) : value}`
}

function interleaveLegacyHistory(
  terms: string[] = [],
  profiles: string[] = [],
): RecentSearch[] {
  const history: RecentSearch[] = []
  // The legacy lists preserve order within each type but have no shared clock.
  for (let i = 0; i < Math.max(terms.length, profiles.length); i++) {
    if (profiles[i]) history.push({type: 'profile', value: profiles[i]})
    if (terms[i]) history.push({type: 'term', value: terms[i]})
  }
  return history
}

function getLegacyLists(entries: RecentSearch[]) {
  return {
    terms: entries
      .filter(item => item.type === 'term')
      .map(item => item.value)
      .slice(0, MAX_LEGACY_TERMS),
    profiles: entries
      .filter(item => item.type === 'profile')
      .map(item => item.value)
      .slice(0, MAX_LEGACY_PROFILES),
  }
}

function legacyListChanged(actual: string[] | undefined, expected: string[]) {
  return (
    actual !== undefined &&
    (actual.length !== expected.length ||
      actual.some((value, index) => value !== expected[index]))
  )
}

function reconcileSearchHistory(
  unified: RecentSearch[] | undefined,
  terms: string[] | undefined,
  profiles: string[] | undefined,
): RecentSearch[] {
  if (!unified) return interleaveLegacyHistory(terms, profiles)

  const expected = getLegacyLists(unified)
  const termsChanged = legacyListChanged(terms, expected.terms)
  const profilesChanged = legacyListChanged(profiles, expected.profiles)
  if (!termsChanged && !profilesChanged) return unified

  // Older builds only write the legacy keys. Keep the order within each changed
  // list and the relative order of entries the older build did not touch.
  return [
    ...interleaveLegacyHistory(
      termsChanged ? terms : undefined,
      profilesChanged ? profiles : undefined,
    ),
    ...unified.filter(
      item =>
        !(termsChanged && item.type === 'term') &&
        !(profilesChanged && item.type === 'profile'),
    ),
  ].slice(0, MAX_RECENT_SEARCHES)
}

export function readSearchHistory(scope: string): RecentSearch[] {
  return reconcileSearchHistory(
    account.get([scope, 'searchHistory']),
    account.get([scope, 'searchTermHistory']),
    account.get([scope, 'searchAccountHistory']),
  )
}

function writeSearchHistory(scope: string, entries: RecentSearch[]) {
  // Keep both legacy lists in sync while older builds are rollback targets.
  const {terms, profiles} = getLegacyLists(entries)
  account.set([scope, 'searchTermHistory'], terms)
  account.set([scope, 'searchAccountHistory'], profiles)
  account.set([scope, 'searchHistory'], entries)
}

export function rememberSearch(scope: string, entry: RecentSearch) {
  const key = recentSearchKey(entry)
  writeSearchHistory(
    scope,
    [
      entry,
      ...readSearchHistory(scope).filter(item => recentSearchKey(item) !== key),
    ].slice(0, MAX_RECENT_SEARCHES),
  )
}

export function removeSearch(scope: string, entry: RecentSearch) {
  const key = recentSearchKey(entry)
  writeSearchHistory(
    scope,
    readSearchHistory(scope).filter(item => recentSearchKey(item) !== key),
  )
}

export function clearSearchHistory(scope: string) {
  writeSearchHistory(scope, [])
}

function readSnapshotValue<T>(raw: string | null): T | undefined {
  if (!raw) return undefined
  // Storage wraps each value in a JSON envelope.
  const envelope: {data?: T} = JSON.parse(raw)
  return envelope.data
}

export function useSearchHistory(scope: string) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const subscriptions = HISTORY_KEYS.map(key =>
        account.addOnValueChangedListener([scope, key], onChange),
      )
      return () => subscriptions.forEach(subscription => subscription.remove())
    },
    [scope],
  )
  const getSnapshot = () =>
    JSON.stringify(HISTORY_KEYS.map(key => account.getRaw([scope, key])))
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const values: [string | null, string | null, string | null] =
    JSON.parse(snapshot)
  const [unified, terms, profiles] = values
  return reconcileSearchHistory(
    readSnapshotValue<RecentSearch[]>(unified),
    readSnapshotValue<string[]>(terms),
    readSnapshotValue<string[]>(profiles),
  )
}
