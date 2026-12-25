import {memo} from 'react'
import {View} from 'react-native'
import {useKeyboardState} from 'react-native-keyboard-controller'
import {useLingui} from '@lingui/react/macro'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {
  SearchProfileRow,
  SearchRow,
  SearchTopicRow,
} from '#/screens/Search/components/SearchRows'
import {atoms as a} from '#/alf'
import {type AutocompleteItem} from '#/components/Autocomplete'
import {useTopicAutocomplete} from '#/components/Autocomplete/useTopicAutocomplete'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as SearchIcon} from '#/components/icons/MagnifyingGlass'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {useAnalytics} from '#/analytics'
import {IS_ANDROID} from '#/env'
import type * as bsky from '#/types/bsky'

let AutocompleteResults = ({
  items,
  isFetching,
  searchText,
  onSubmit,
  onResultPress,
  onProfileClick,
  onTopicClick,
}: {
  items: AutocompleteItem[]
  isFetching: boolean
  searchText: string
  onSubmit: () => void
  onResultPress: () => void
  onProfileClick: (profile: bsky.profile.AnyProfileView) => void
  onTopicClick: (value: string) => void
}): React.ReactNode => {
  const ax = useAnalytics()
  const {t: l} = useLingui()
  const moderationOpts = useModerationOpts()
  const topics = useTopicAutocomplete(searchText)
  const profilesLoading = (isFetching && !items.length) || !moderationOpts
  const label = l`Search for “${searchText}”`
  const keyboardHeight = useKeyboardState(state =>
    state.isVisible ? state.height : 0,
  )

  return (
    <Layout.Content
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={
        IS_ANDROID ? {paddingBottom: keyboardHeight} : undefined
      }
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={IS_ANDROID ? 'none' : 'on-drag'}>
      {profilesLoading && topics.length === 0 ? (
        <View style={[a.py_xl, a.align_center]}>
          <Loader size="xl" />
        </View>
      ) : (
        <>
          <SearchRow
            name={label}
            label={label}
            icon={SearchIcon}
            onPress={onSubmit}
          />
          {topics.map(topic => (
            <SearchTopicRow
              key={topic.key}
              value={topic.value}
              counts={topic}
              trending={topic.trending}
              onPress={() => onTopicClick(topic.value)}
            />
          ))}
          {items.map((item, index) => {
            if (item.type !== 'profile' || !moderationOpts) return null
            return (
              <SearchProfileRow
                key={item.key}
                testID={`searchAutoCompleteResult-${item.profile.handle}`}
                profile={item.profile}
                moderationOpts={moderationOpts}
                onPress={() => {
                  ax.metric('search:autocomplete:press', {
                    profileDid: item.profile.did,
                    position: index,
                  })
                  onProfileClick(item.profile)
                  onResultPress()
                }}
              />
            )
          })}
        </>
      )}
    </Layout.Content>
  )
}
AutocompleteResults = memo(AutocompleteResults)
export {AutocompleteResults}
