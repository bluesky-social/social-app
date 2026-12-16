import {type QueryClient} from '@tanstack/react-query'

const fetchedAt = new WeakMap<object, number>()

/**
 * When the query result containing `value` was fetched, or undefined if it
 * never passed through a tracked query (e.g. an object built in `select`).
 */
export function getFetchedAt(value: object): number | undefined {
  return fetchedAt.get(value)
}

/**
 * For objects derived from fetched data outside a query (e.g. a PostView built
 * from a quote embed), so they age like the data they came from.
 */
export function inheritFetchedAt<T extends object>(from: object, to: T): T {
  const at = fetchedAt.get(from)
  if (at !== undefined) fetchedAt.set(to, at)
  return to
}

/**
 * Stamps every object reachable from `data` with `at`. Already-stamped objects
 * are skipped along with their subtrees, so an infinite query only walks the
 * page it just fetched - earlier pages keep their original timestamps.
 */
export function stampFetchedAt(
  data: unknown,
  at: number,
  onStamp?: (value: object) => void,
) {
  if (typeof data !== 'object' || data === null) return
  if (fetchedAt.has(data)) return
  fetchedAt.set(data, at)
  if (Array.isArray(data)) {
    for (const item of data) stampFetchedAt(item, at, onStamp)
  } else {
    onStamp?.(data)
    for (const key in data) {
      stampFetchedAt((data as Record<string, unknown>)[key], at, onStamp)
    }
  }
}

/*
 * Relies on `structuralSharing: false` (see createQueryClient), so every fetch
 * produces fresh objects rather than reusing ones stamped by an earlier fetch.
 *
 * Stamps with when the request started, not when it resolved: a response that
 * was requested before a write reflects the server from before that write, no
 * matter how late it lands. Hydrated queries keep their original
 * dataUpdatedAt, which is what we want.
 *
 * A hand-written update (setQueryData) brings no news from the server, so the
 * objects it creates - usually copies of fetched ones with a field changed -
 * are stamped with the query's last fetch, or 0 (unknown age, treated as
 * oldest) if it never fetched. Stamping them "now" would make old server
 * values look fresh and drop local changes early.
 */
export function trackFetchedAt(
  queryClient: QueryClient,
  /** Called once for each newly fetched object, e.g. to keep snapshots. */
  onStamp?: (value: object) => void,
) {
  const requestStartedAt = new WeakMap<object, number>()
  const lastFetchedAt = new WeakMap<object, number>()
  return queryClient.getQueryCache().subscribe(event => {
    if (event.type === 'added') {
      const {data, dataUpdatedAt} = event.query.state
      if (data !== undefined) {
        lastFetchedAt.set(event.query, dataUpdatedAt)
        stampFetchedAt(data, dataUpdatedAt, onStamp)
      }
    } else if (event.type === 'updated') {
      const {action, query} = event
      if (action.type === 'fetch') {
        requestStartedAt.set(query, Date.now())
      } else if (action.type === 'success' && action.manual) {
        // May land mid-fetch, so leave that fetch's start time in place.
        const {data} = query.state
        if (data !== undefined) {
          stampFetchedAt(data, lastFetchedAt.get(query) ?? 0, onStamp)
        }
      } else if (action.type === 'success' || action.type === 'setState') {
        // setState is how hydrate() restores a query that already exists
        const {data, dataUpdatedAt} = query.state
        let at = dataUpdatedAt
        if (action.type === 'success') {
          at = requestStartedAt.get(query) ?? dataUpdatedAt
          requestStartedAt.delete(query)
        }
        lastFetchedAt.set(query, at)
        if (data !== undefined) stampFetchedAt(data, at, onStamp)
      } else if (action.type === 'error') {
        requestStartedAt.delete(query)
      }
    }
  })
}
