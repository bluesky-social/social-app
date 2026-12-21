import {useDebouncedValue} from '#/lib/hooks/useDebouncedValue'
import {topicKey} from '#/lib/strings/topics'
import {useSearchTopicsQuery} from '#/state/queries/search-topics'
import {Features, useAnalytics} from '#/analytics'
import {app} from '#/lexicons'
import {type AutocompleteItem, type AutocompleteTopic} from './types'
import {useAutocomplete} from './useAutocomplete'

export function useTopicAutocomplete(query: string): AutocompleteTopic[] {
  const ax = useAnalytics()
  const q = query.trim()
  const debounced = useDebouncedValue(q, 250)
  const showTopics =
    ax.features.enabled(Features.TopicsEnable) &&
    !!q &&
    app.bsky.feed.post.topic.matches({value: q})
  const results = useSearchTopicsQuery(
    debounced,
    showTopics && q === debounced,
    {
      limit: 6,
      keepPreviousResults: true,
    },
  )
  const topics = showTopics && !results.isError ? (results.data ?? []) : []
  const {data: activeTopics} = useSearchTopicsQuery('', topics.length > 0)
  const trendingKeys = new Set(
    activeTopics
      ?.filter(topic => topic.postCountWindow > 0)
      .map(({value}) => topicKey(value)),
  )

  return topics.map(({value, postCount}, index) => {
    const key = topicKey(value)
    return {
      key: `topic-${key}`,
      type: 'topic',
      value,
      postCount,
      trending: trendingKeys.has(key),
      startsSection: index === 0,
      endsSection: index === topics.length - 1,
    }
  })
}

export function useSearchAutocomplete(query: string): AutocompleteItem[] {
  const {items} = useAutocomplete({
    type: 'profile',
    query,
    showSearchFallback: true,
  })
  const topics = useTopicAutocomplete(query)
  if (!topics.length) return items

  if (items[0]?.type === 'search') {
    return [items[0], ...topics, ...items.slice(1)]
  }

  // The topic query can succeed before the actor query supplies the fallback.
  return [{key: `search-${query}`, type: 'search', value: query}, ...topics]
}
