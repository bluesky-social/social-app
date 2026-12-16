import {getFetchedAt, inheritFetchedAt} from './fetchedAt'

const DEFAULT_LIMIT = 2000

/**
 * The best server copy seen of each entity, by key. A newer copy replaces the
 * stored one unless it's less complete (e.g. a quoted post without counts),
 * in which case its fields are merged over the stored copy. Least recently
 * used entries are evicted past `limit`.
 */
export class SnapshotTable<T extends object> {
  private entries = new Map<string, T>()
  private completeness: (value: T) => number
  private limit: number

  constructor({
    completeness,
    limit = DEFAULT_LIMIT,
  }: {
    completeness: (value: T) => number
    limit?: number
  }) {
    this.completeness = completeness
    this.limit = limit
  }

  get(key: string): T | undefined {
    const value = this.entries.get(key)
    if (value !== undefined) {
      this.entries.delete(key)
      this.entries.set(key, value)
    }
    return value
  }

  /** Returns the value now stored, which may be a merge of the two copies. */
  put(key: string, value: T): T {
    const prev = this.entries.get(key)
    let next = value
    if (prev && prev !== value) {
      const prevAt = getFetchedAt(prev) ?? 0
      const at = getFetchedAt(value) ?? 0
      if (at < prevAt) {
        next = prev
      } else if (this.completeness(value) < this.completeness(prev)) {
        /*
         * Stamped with the older copy's time, since some of its fields are
         * that old: shadows are released no earlier than they'd be for it.
         */
        next = inheritFetchedAt(prev, {...prev, ...definedOnly(value)})
      }
    }
    this.entries.delete(key)
    this.entries.set(key, next)
    if (this.entries.size > this.limit) {
      const oldest = this.entries.keys().next().value
      if (oldest !== undefined) this.entries.delete(oldest)
    }
    return next
  }
}

function definedOnly<T extends object>(value: T): Partial<T> {
  const result: Partial<T> = {}
  for (const key in value) {
    if (value[key] !== undefined) result[key] = value[key]
  }
  return result
}
