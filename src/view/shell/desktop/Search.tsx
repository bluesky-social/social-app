import {useRef, useState} from 'react'
import {type TextInput, View} from 'react-native'
import {useSift} from '@bsky.app/sift'
import {StackActions, useNavigation} from '@react-navigation/native'

import {mergeRefs} from '#/lib/merge-refs'
import {type NavigationProp} from '#/lib/routes/types'
import {logger} from '#/logger'
import {useSession} from '#/state/session'
import {renderSearchAutocompleteResult} from '#/screens/Search/components/SearchAutocompleteInput/renderResult'
import {rememberSearch} from '#/screens/Search/searchHistory'
import {atoms as a} from '#/alf'
import {
  Autocomplete as AutocompleteBase,
  type AutocompleteItem,
} from '#/components/Autocomplete'
import {useSearchAutocomplete} from '#/components/Autocomplete/useTopicAutocomplete'
import {SearchInput} from '#/components/forms/SearchInput'
import {type RecentSearch} from '#/storage'

export function DesktopSearch() {
  const navigation = useNavigation<NavigationProp>()
  const {currentAccount} = useSession()
  const historyScope = currentAccount?.did ?? 'pwi'
  const [active, setActive] = useState(false)
  const [query, setQuery] = useState<string>('')
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const showResults = active && !!query.length

  const sift = useSift({
    offset: a.p_sm.padding,
    placement: 'bottom',
  })

  const onFocus = () => {
    if (query.length) setActive(true)
  }

  const onBlur = () => {
    setActive(false)
  }

  const onChangeText = (text: string) => {
    setQuery(text)
    if (!active) {
      setActive(true)
    }
  }

  const onClearText = () => {
    setQuery('')
    setActive(false)
  }

  const saveRecentSearch = (entry: RecentSearch) => {
    try {
      rememberSearch(historyScope, entry)
    } catch (error) {
      logger.warn('DesktopSearch: could not save recent search', {
        safeMessage: error,
      })
    }
  }

  const onSubmit = () => {
    if (!query.length) return
    onClearText()
    inputRef.current?.blur()
    saveRecentSearch({type: 'term', value: query})
    navigation.dispatch(StackActions.push('Search', {q: query}))
  }

  const onSelect = (item: AutocompleteItem) => {
    if (item.type === 'tag' || item.type === 'emoji') return
    onClearText()
    inputRef.current?.blur()
    if (item.type === 'profile') {
      saveRecentSearch({type: 'profile', value: item.profile.did})
      navigation.navigate('Profile', {name: item.profile.handle})
    } else if (item.type === 'search') {
      saveRecentSearch({type: 'term', value: item.value})
      navigation.navigate('Search', {q: item.value})
    } else if (item.type === 'topic') {
      saveRecentSearch({type: 'topic', value: item.value})
      navigation.navigate('TopicFeed', {value: item.value})
    }
  }

  return (
    <View collapsable={false} ref={sift.refs.setAnchor}>
      <SearchInput
        hotkey
        value={query}
        onFocus={onFocus}
        onBlur={onBlur}
        onChangeText={onChangeText}
        onClearText={onClearText}
        onSubmitEditing={onSubmit}
        {...sift.targetProps}
        ref={mergeRefs([sift.targetProps.ref, inputRef])}
      />
      {showResults && (
        <Inner
          query={query}
          sift={sift}
          onSelect={onSelect}
          onDismiss={() => setActive(false)}
        />
      )}
    </View>
  )
}

function Inner({
  query,
  sift,
  onSelect,
  onDismiss,
}: {
  query: string
  sift: ReturnType<typeof useSift>
  onSelect: (item: AutocompleteItem) => void
  onDismiss: () => void
}) {
  const items = useSearchAutocomplete(query)

  return items && items.length ? (
    <AutocompleteBase
      sift={sift}
      data={items}
      render={renderSearchAutocompleteResult}
      onSelect={onSelect}
      onDismiss={onDismiss}
    />
  ) : null
}
