import {View} from 'react-native'
import {Plural, Trans, useLingui} from '@lingui/react/macro'

import {createLimit} from '#/lib/async/limit'
import {topicKey} from '#/lib/strings/topics'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useProfilesQuery} from '#/state/queries/profile'
import {useSearchTopicsQuery} from '#/state/queries/search-topics'
import {
  SearchProfileRow,
  SearchRow,
  SearchTopicRow,
} from '#/screens/Search/components/SearchRows'
import {recentSearchKey} from '#/screens/Search/searchHistory'
import {
  countActiveFilters,
  parseHistoryEntry,
} from '#/screens/Search/searchParams'
import {atoms as a, useTheme} from '#/alf'
import * as Layout from '#/components/Layout'
import {Pressable} from '#/components/Pressable'
import * as Prompt from '#/components/Prompt'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type RecentSearch} from '#/storage'
import type * as bsky from '#/types/bsky'

const RECENT_TOPIC_SEARCH_LIMIT = 6
const scheduleRecentTopicLookup = createLimit(4)

export function SearchHistory({
  entries,
  onItemClick,
  onProfileClick,
  onTopicClick,
  onRemove,
  onClearAll,
}: {
  entries: RecentSearch[]
  onItemClick: (item: string) => void
  onProfileClick: (profile: bsky.profile.AnyProfileView) => void
  onTopicClick: (topic: string) => void
  onRemove: (entry: RecentSearch) => void
  onClearAll: () => void
}) {
  const ax = useAnalytics()
  const t = useTheme()
  const {t: l} = useLingui()
  const moderationOpts = useModerationOpts()
  const clearAllPromptControl = Prompt.usePromptControl()
  const topicsEnabled = ax.features.enabled(ax.features.TopicsEnable)
  const {data, isPending, isPlaceholderData} = useProfilesQuery({
    handles: entries
      .filter(item => item.type === 'profile')
      .map(item => item.value)
      .sort(),
    maintainData: true,
  })
  const visibleEntries = entries.filter(
    item => item.type !== 'topic' || topicsEnabled,
  )

  return (
    <Layout.Content
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled">
      {visibleEntries.length > 0 && (
        <View style={[a.w_full, a.pb_lg]}>
          <View
            style={[a.flex_row, a.align_center, a.justify_between, a.px_lg]}>
            <Text
              accessibilityRole="header"
              style={[a.text_md, a.font_semi_bold]}>
              <Trans context="Search history">Recent</Trans>
            </Text>
            <Pressable
              testID="searchHistoryClearAllBtn"
              accessibilityRole="button"
              accessibilityLabel={l`Clear all recent searches`}
              accessibilityHint={undefined}
              style={[a.justify_center, {minHeight: 40}]}
              onPress={() => clearAllPromptControl.open()}>
              <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                <Trans context="action">Clear all</Trans>
              </Text>
            </Pressable>
          </View>
          {visibleEntries.map((entry, position) => {
            const key = recentSearchKey(entry)
            const remove = () => onRemove(entry)
            if (entry.type === 'profile') {
              const profile = data?.profiles.find(
                profile => profile.did === entry.value,
              )
              if (!profile || !moderationOpts) {
                const loading = isPending || isPlaceholderData || !!profile
                const name = loading
                  ? l`Loading profile…`
                  : l`Profile unavailable`
                return (
                  <SearchRow
                    key={key}
                    name={name}
                    detailText={entry.value}
                    removeLabel={l`Remove profile ${entry.value} from recent searches`}
                    onRemove={remove}
                  />
                )
              }
              return (
                <SearchProfileRow
                  key={key}
                  profile={profile}
                  moderationOpts={moderationOpts}
                  onPress={() => {
                    ax.metric('search:recent:press', {
                      profileDid: profile.did,
                      position,
                    })
                    onProfileClick(profile)
                  }}
                  onRemove={remove}
                />
              )
            }
            if (entry.type === 'topic') {
              return (
                <RecentTopicRow
                  key={key}
                  value={entry.value}
                  onPress={onTopicClick}
                  onRemove={remove}
                />
              )
            }
            const {q, filters} = parseHistoryEntry(entry.value)
            const filterCount = countActiveFilters(filters)
            return (
              <SearchRow
                key={key}
                name={q}
                label={l`Search for ${q}`}
                detailText={
                  filterCount > 0 && (
                    <Plural
                      value={filterCount}
                      one="+# filter"
                      other="+# filters"
                    />
                  )
                }
                onPress={() => {
                  ax.metric('search:query', {source: 'history', filterCount})
                  onItemClick(entry.value)
                }}
                onRemove={remove}
              />
            )
          })}
        </View>
      )}
      <Prompt.Basic
        control={clearAllPromptControl}
        title={l`Clear all recent searches?`}
        description={l`This can’t be undone, and all of your recent searches will be removed.`}
        onConfirm={onClearAll}
        confirmButtonCta={l({message: 'Clear', context: 'action'})}
        cancelButtonCta={l`Cancel`}
        confirmButtonColor="negative"
      />
    </Layout.Content>
  )
}

function RecentTopicRow({
  value,
  onPress,
  onRemove,
}: {
  value: string
  onPress: (topic: string) => void
  onRemove: () => void
}) {
  const {data} = useSearchTopicsQuery(value, true, {
    limit: RECENT_TOPIC_SEARCH_LIMIT,
    schedule: scheduleRecentTopicLookup,
  })
  const key = topicKey(value)
  const topic = data?.find(item => topicKey(item.value) === key)
  // A full prefix result can omit the exact match.
  const {data: widerResults} = useSearchTopicsQuery(
    value,
    !topic && data?.length === RECENT_TOPIC_SEARCH_LIMIT,
    {limit: 100, schedule: scheduleRecentTopicLookup},
  )
  const counts =
    topic ?? widerResults?.find(item => topicKey(item.value) === key)
  return (
    <SearchTopicRow
      recent
      value={value}
      counts={counts}
      onPress={() => onPress(value)}
      onRemove={onRemove}
    />
  )
}
