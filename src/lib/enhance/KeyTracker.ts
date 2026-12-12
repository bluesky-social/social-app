import {type EntityStore} from '#/state/entities'
import {type ShadowEntry} from '#/state/entities/ShadowTable'

type Table = 'posts' | 'profiles'

/**
 * Records which entities a component's `select` read, and the shadow entry it
 * saw for each, so the component re-renders only when one of those changes.
 *
 * `getRevision` compares against what was seen rather than counting events,
 * so a write that lands between render and subscribe is still caught.
 */
export class KeyTracker {
  private store: EntityStore
  private seen = {
    posts: new Map<string, ShadowEntry<object> | undefined>(),
    profiles: new Map<string, ShadowEntry<object> | undefined>(),
  }
  private revision = 0

  constructor(store: EntityStore) {
    this.store = store
  }

  read<T extends object>(
    table: Table,
    key: string,
  ): ShadowEntry<T> | undefined {
    const entry = this.store[table].get(key) as ShadowEntry<T> | undefined
    this.seen[table].set(key, entry)
    return entry
  }

  subscribe = (onChange: () => void) => {
    const listen = (table: Table) =>
      this.store[table].subscribeAll(key => {
        if (this.seen[table].has(key)) onChange()
      })
    const unsubscribePosts = listen('posts')
    const unsubscribeProfiles = listen('profiles')
    return () => {
      unsubscribePosts()
      unsubscribeProfiles()
    }
  }

  /** Idempotent until the next write, as useSyncExternalStore requires. */
  getRevision = () => {
    let changed = false
    for (const table of ['posts', 'profiles'] as const) {
      for (const [key, seen] of this.seen[table]) {
        const current = this.store[table].get(key)
        if (current !== seen) {
          this.seen[table].set(key, current)
          changed = true
        }
      }
    }
    if (changed) this.revision++
    return this.revision
  }
}
