import {View} from 'react-native'
import {SiftItem} from '@bsky.app/sift'
import {useLingui} from '@lingui/react/macro'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {
  SearchProfileRow,
  SearchRow,
  SearchTopicRow,
} from '#/screens/Search/components/SearchRows'
import {atoms as a, useTheme} from '#/alf'
import {type AutocompleteItemProps} from '#/components/Autocomplete'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as SearchIcon} from '#/components/icons/MagnifyingGlass'

export function renderSearchAutocompleteResult(result: AutocompleteItemProps) {
  return <SearchAutocompleteResult {...result} />
}

function SearchAutocompleteResult({
  active,
  item,
  props,
}: AutocompleteItemProps) {
  const t = useTheme()
  const {t: l} = useLingui()
  const moderationOpts = useModerationOpts()

  const renderOption = (
    label: string,
    content: (active: boolean) => React.ReactNode,
  ) => (
    <SiftItem
      {...props}
      accessibilityLabel={label}
      accessibilityHint={undefined}
      style={a.flex_1}>
      {({hovered, pressed}) => content(active || hovered || pressed)}
    </SiftItem>
  )

  switch (item.type) {
    case 'search': {
      const label = l`Search for “${item.value}”`
      return (
        <SearchRow
          name={label}
          label={label}
          icon={SearchIcon}
          renderOption={renderOption}
        />
      )
    }
    case 'topic':
      return (
        <View
          style={[
            item.startsSection && a.border_t,
            item.endsSection && a.border_b,
            {borderColor: t.palette.contrast_50},
          ]}>
          <SearchTopicRow
            value={item.value}
            counts={item}
            trending={item.trending}
            renderOption={renderOption}
          />
        </View>
      )
    case 'profile':
      return moderationOpts ? (
        <SearchProfileRow
          profile={item.profile}
          moderationOpts={moderationOpts}
          renderOption={renderOption}
        />
      ) : null
    default:
      return null
  }
}
