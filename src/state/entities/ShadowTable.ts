import {batchedUpdates} from '#/lib/batchedUpdates'
import {getFetchedAt} from './fetchedAt'

/**
 * How long after a write we keep overriding server data that disagrees with
 * it. The AppView indexes writes asynchronously, so a fetch that lands shortly
 * after a like can still say "not liked".
 */
export const APPVIEW_LAG_GRACE_MS = 10_000

/** Optimistic sentinel for a record whose uri hasn't come back yet. */
export const PENDING = 'pending'

/**
 * Immutable: every write replaces the entry, so it doubles as the
 * useSyncExternalStore snapshot.
 */
export type ShadowEntry<T> = {
  readonly value: Partial<T>
  readonly writtenAt: Readonly<Partial<Record<keyof T, number>>>
}

type Listener<T> = (key: string, value: Partial<T>) => void

/**
 * Local overrides for server-owned entities, keyed by uri (posts) or did
 * (profiles) rather than by object identity, so one write applies to every
 * copy of the entity in every query.
 *
 * A field stops applying to a given server snapshot once that snapshot was
 * fetched more than APPVIEW_LAG_GRACE_MS after the field was written - the
 * server has caught up, so it wins. Snapshots fetched before the write, or of
 * unknown age, keep the override.
 */
export class ShadowTable<T extends object> {
  private entries = new Map<string, ShadowEntry<T>>()
  private listeners = new Map<string, Set<Listener<T>>>()
  private allListeners = new Set<Listener<T>>()

  get(key: string): ShadowEntry<T> | undefined {
    return this.entries.get(key)
  }

  update(key: string, value: Partial<T>, now = Date.now()) {
    const prev = this.entries.get(key)
    const writtenAt: Partial<Record<keyof T, number>> = {...prev?.writtenAt}
    for (const field of Object.keys(value) as Array<keyof T>) {
      writtenAt[field] = now
    }
    this.entries.set(key, {value: {...prev?.value, ...value}, writtenAt})
    batchedUpdates(() => {
      this.listeners.get(key)?.forEach(listener => listener(key, value))
      this.allListeners.forEach(listener => listener(key, value))
    })
  }

  subscribe(key: string, listener: Listener<T>) {
    let set = this.listeners.get(key)
    if (!set) {
      set = new Set()
      this.listeners.set(key, set)
    }
    set.add(listener)
    return () => {
      set.delete(listener)
      if (set.size === 0) this.listeners.delete(key)
    }
  }

  subscribeAll(listener: Listener<T>) {
    this.allListeners.add(listener)
    return () => {
      this.allListeners.delete(listener)
    }
  }
}

/**
 * The fields of `entry` that still override `base`. Returns undefined when
 * none do, so callers can hand back `base` untouched.
 */
export function resolveShadow<T extends object>(
  entry: ShadowEntry<T> | undefined,
  base: object,
): Partial<T> | undefined {
  if (!entry) return undefined
  const baseFetchedAt = getFetchedAt(base)
  if (baseFetchedAt === undefined) return entry.value

  let resolved: Partial<T> | undefined
  for (const field of Object.keys(entry.value) as Array<keyof T>) {
    const value = entry.value[field]
    const writtenAt = entry.writtenAt[field] ?? 0
    if (
      value === PENDING ||
      baseFetchedAt <= writtenAt + APPVIEW_LAG_GRACE_MS
    ) {
      resolved ??= {}
      resolved[field] = value
    }
  }
  return resolved
}
