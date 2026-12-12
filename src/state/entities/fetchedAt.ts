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
export function stampFetchedAt(data: unknown, at: number) {
  if (typeof data !== 'object' || data === null) return
  if (fetchedAt.has(data)) return
  fetchedAt.set(data, at)
  if (Array.isArray(data)) {
    for (const item of data) stampFetchedAt(item, at)
  } else {
    for (const key in data) {
      stampFetchedAt((data as Record<string, unknown>)[key], at)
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
 */
export function trackFetchedAt(queryClient: QueryClient) {
  const requestStartedAt = new WeakMap<object, number>()
  return queryClient.getQueryCache().subscribe(event => {
    if (event.type === 'added') {
      const {data, dataUpdatedAt} = event.query.state
      if (data !== undefined) stampFetchedAt(data, dataUpdatedAt)
    } else if (event.type === 'updated') {
      const {action, query} = event
      if (action.type === 'fetch') {
        requestStartedAt.set(query, Date.now())
      } else if (action.type === 'success' || action.type === 'setState') {
        // setState is how hydrate() restores a query that already exists
        const {data, dataUpdatedAt} = query.state
        let startedAt: number | undefined
        // A manual setQueryData can land mid-fetch; leave that fetch's start.
        if (action.type === 'success' && !action.manual) {
          startedAt = requestStartedAt.get(query)
          requestStartedAt.delete(query)
        }
        if (data !== undefined) {
          stampFetchedAt(data, startedAt ?? dataUpdatedAt)
        }
      } else if (action.type === 'error') {
        requestStartedAt.delete(query)
      }
    }
  })
}
