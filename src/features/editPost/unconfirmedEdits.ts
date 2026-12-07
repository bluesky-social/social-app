import {useSyncExternalStore} from 'react'

/*
 * Posts whose edit the PDS saved but the AppView never showed. The PDS now
 * holds a CID the AppView doesn't, so another edit would always fail the swap
 * check, and the AppView only takes one edit anyway.
 */
const uris = new Set<string>()
const listeners = new Set<() => void>()

export function markEditUnconfirmed(uri: string) {
  uris.add(uri)
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useIsEditUnconfirmed(uri: string) {
  return useSyncExternalStore(subscribe, () => uris.has(uri))
}
