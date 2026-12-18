import {useSearchTopicsQuery} from '#/state/queries/search-topics'
import {account} from '#/storage'

const MAX_RECENT_TOPICS = 3

export function topicKey(value: string): string {
  return value.normalize('NFC').toLowerCase()
}

export function getRecentTopics(did: string): string[] {
  return (account.get([did, 'recentPostTopics']) ?? []).slice(
    0,
    MAX_RECENT_TOPICS,
  )
}

export function useRecentTopic(value: string) {
  const {data, isFetching, isError} = useSearchTopicsQuery(value, true, {
    limit: 100,
    staleTime: 0,
  })
  if (isFetching || isError) return undefined

  const key = topicKey(value)
  return data?.find(topic => topicKey(topic.value) === key)
}

export function rememberPublishedTopics(did: string, values: string[]) {
  if (!values.length) return

  const key: [string, 'recentPostTopics'] = [did, 'recentPostTopics']
  const previous = getRecentTopics(did)
  const recent = new Map<string, string>()
  for (const value of [...values, ...previous]) {
    const normalized = topicKey(value)
    if (!recent.has(normalized)) recent.set(normalized, value)
  }
  account.set(key, Array.from(recent.values()).slice(0, MAX_RECENT_TOPICS))
}
