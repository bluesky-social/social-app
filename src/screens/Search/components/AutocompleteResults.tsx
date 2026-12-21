import {memo} from 'react'
import {TouchableOpacity, View, type ViewStyle} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {makeTopicLink} from '#/lib/routes/links'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {SearchProfileCard} from '#/screens/Search/components/SearchProfileCard'
import {atoms as a, native, useTheme} from '#/alf'
import {type AutocompleteItem} from '#/components/Autocomplete'
import {TopicSuggestion} from '#/components/Autocomplete/AutocompleteItemTopic'
import {useTopicAutocomplete} from '#/components/Autocomplete/useTopicAutocomplete'
import * as Layout from '#/components/Layout'
import {Link} from '#/components/Link'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {IS_NATIVE} from '#/env'
import type * as bsky from '#/types/bsky'

let AutocompleteResults = ({
  items,
  isFetching,
  searchText,
  onSubmit,
  onResultPress,
  onProfileClick,
}: {
  items: AutocompleteItem[]
  isFetching: boolean
  searchText: string
  onSubmit: () => void
  onResultPress: () => void
  onProfileClick: (profile: bsky.profile.AnyProfileView) => void
}): React.ReactNode => {
  const ax = useAnalytics()
  const {t: l} = useLingui()
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const topics = useTopicAutocomplete(searchText)
  const profilesLoading = (isFetching && !items.length) || !moderationOpts

  return (
    <>
      {profilesLoading && topics.length === 0 ? (
        <Layout.Content>
          <View style={[a.py_xl, a.align_center]}>
            <Loader size="xl" />
          </View>
        </Layout.Content>
      ) : (
        <Layout.Content
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag">
          <SearchLinkCard
            label={l`Search for “${searchText}”`}
            onPress={native(onSubmit)}
            to={
              IS_NATIVE
                ? undefined
                : `/search?q=${encodeURIComponent(searchText)}`
            }
            style={a.border_b}
          />
          {topics.length > 0 && (
            <View
              style={[
                a.gap_sm,
                a.px_md,
                a.pt_md,
                a.pb_lg,
                a.border_b,
                t.atoms.border_contrast_low,
              ]}>
              <Text
                accessibilityRole="header"
                style={[
                  a.text_sm,
                  a.font_semi_bold,
                  t.atoms.text_contrast_medium,
                ]}>
                {l`Topics`}
              </Text>
              <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
                {topics.map(topic => (
                  <TopicSuggestion key={topic.key} topic={topic}>
                    {(label, content) => (
                      <Link
                        to={makeTopicLink(topic.value)}
                        label={label}
                        onPress={onResultPress}
                        style={[
                          a.max_w_full,
                          a.gap_xs,
                          a.px_md,
                          a.py_sm,
                          a.rounded_full,
                          a.border,
                          t.atoms.border_contrast_low,
                          t.atoms.bg_contrast_25,
                        ]}
                        hoverStyle={t.atoms.bg_contrast_50}>
                        {content}
                      </Link>
                    )}
                  </TopicSuggestion>
                ))}
              </View>
            </View>
          )}
          {items.map((item, index) => {
            if (item.type !== 'profile' || !moderationOpts) return null
            return (
              <SearchProfileCard
                key={item.key}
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
          <View style={{height: 200}} />
        </Layout.Content>
      )}
    </>
  )
}
AutocompleteResults = memo(AutocompleteResults)
export {AutocompleteResults}

let SearchLinkCard = ({
  label,
  to,
  onPress,
  style,
}: {
  label: string
  to?: string
  onPress?: () => void
  style?: ViewStyle
}): React.ReactNode => {
  const t = useTheme()

  const inner = (
    <View
      style={[a.flex_1, a.py_lg, a.px_md, t.atoms.border_contrast_low, style]}>
      <Text emoji style={[a.text_md, t.atoms.text]}>
        {label}
      </Text>
    </View>
  )

  if (onPress) {
    return (
      <TouchableOpacity
        onPress={onPress}
        accessibilityLabel={label}
        accessibilityHint="">
        {inner}
      </TouchableOpacity>
    )
  }

  if (to) {
    return (
      <Link label={label} to={to}>
        {inner}
      </Link>
    )
  }

  return inner
}
