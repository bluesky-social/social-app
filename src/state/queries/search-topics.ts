import {useQuery} from '@tanstack/react-query'

import {AbortError} from '#/lib/async/cancelable'
import {type createLimit} from '#/lib/async/limit'
import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {useAppviewClient} from '#/state/session'
import {app} from '#/lexicons'

export function useSearchTopicsQuery(
  q: string,
  enabled: boolean,
  {
    limit,
    staleTime = STALE.MINUTES.ONE,
    keepPreviousResults = false,
    schedule,
  }: {
    limit?: number
    staleTime?: number
    keepPreviousResults?: boolean
    schedule?: ReturnType<typeof createLimit>
  } = {},
) {
  const client = useAppviewClient()
  return useQuery({
    queryKey: createQueryKey('search-topics', {q, limit, did: client.did}),
    enabled,
    staleTime,
    queryFn({signal}) {
      const fetchTopics = async () => {
        // History can unmount while its requests are still queued.
        if (signal.aborted) throw new AbortError()
        const data = await client.call(
          app.bsky.feed.searchTopics,
          {q: q || undefined, limit},
          {signal},
        )
        return data.topics
      }
      return schedule ? schedule(fetchTopics) : fetchTopics()
    },
    placeholderData: keepPreviousResults
      ? (previousData, previousQuery) =>
          previousQuery?.queryKey[1].did === client.did
            ? previousData
            : undefined
      : undefined,
  })
}
