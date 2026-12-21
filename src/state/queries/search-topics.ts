import {useQuery} from '@tanstack/react-query'

import {topicKey} from '#/lib/strings/topics'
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
  }: {limit?: number; staleTime?: number; keepPreviousResults?: boolean} = {},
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
    placeholderData: keepPreviousResults
      ? (previousData, previousQuery) =>
          previousQuery?.queryKey[1].did === client.did
            ? previousData
            : undefined
      : undefined,
  })
}

export function useTrendingTopicKeys(enabled = true) {
  const {data} = useSearchTopicsQuery('', enabled)
  return new Set(
    data
      ?.filter(topic => topic.postCountWindow > 0)
      .map(({value}) => topicKey(value)),
  )
}
