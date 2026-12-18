import {useQuery} from '@tanstack/react-query'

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
  }: {limit?: number; staleTime?: number} = {},
) {
  const client = useAppviewClient()
  return useQuery({
    queryKey: createQueryKey('search-topics', {q, limit, did: client.did}),
    enabled,
    staleTime,
    async queryFn({signal}) {
      const data = await client.call(
        app.bsky.feed.searchTopics,
        {q: q || undefined, limit},
        {signal},
      )
      return data.topics
    },
  })
}
