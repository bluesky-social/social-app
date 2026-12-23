import {useCallback, useMemo, useSyncExternalStore} from 'react'

import {topicKey} from '#/lib/strings/topics'
import {account, type RecentSearch} from '#/storage'

const MAX_LEGACY_TERMS = 6
const MAX_LEGACY_PROFILES = 10
const MAX_RECENT_SEARCHES = 16

export function recentSearchKey({type, value}: RecentSearch) {
  return `${type}:${type === 'topic' ? topicKey(value) : value}`
}

function readLegacyHistory(scope: string): RecentSearch[] {
  const terms = account.get([scope, 'searchTermHistory']) ?? []
  const profiles = account.get([scope, 'searchAccountHistory']) ?? []
  const history: RecentSearch[] = []
  // The legacy lists preserve order within each type but have no shared clock.
  for (let i = 0; i < Math.max(terms.length, profiles.length); i++) {
    if (profiles[i]) history.push({type: 'profile', value: profiles[i]})
    if (terms[i]) history.push({type: 'term', value: terms[i]})
  }
  return history
}

export function readSearchHistory(scope: string): RecentSearch[] {
  return account.get([scope, 'searchHistory']) ?? readLegacyHistory(scope)
}

function writeSearchHistory(scope: string, entries: RecentSearch[]) {
  // Keep both legacy lists in sync while older builds are rollback targets.
  const terms = entries
    .filter(item => item.type === 'term')
    .map(item => item.value)
  const profiles = entries
    .filter(item => item.type === 'profile')
    .map(item => item.value)
  account.set([scope, 'searchTermHistory'], terms.slice(0, MAX_LEGACY_TERMS))
  account.set(
    [scope, 'searchAccountHistory'],
    profiles.slice(0, MAX_LEGACY_PROFILES),
  )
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

export function useSearchHistory(scope: string) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const subscription = account.addOnValueChangedListener(
        [scope, 'searchHistory'],
        onChange,
      )
      return () => subscription.remove()
    },
    [scope],
  )
  const getSnapshot = () => account.getRaw([scope, 'searchHistory'])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return useMemo(
    () =>
      snapshot === undefined
        ? readLegacyHistory(scope)
        : (account.get([scope, 'searchHistory']) ?? []),
    [scope, snapshot],
  )
}
