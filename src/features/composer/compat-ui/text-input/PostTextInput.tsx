import {useImperativeHandle, useRef} from 'react'
import {Pressable, type TextInput} from 'react-native'
import {type TapperActiveFacet} from '@bsky.app/tapper'

import {atoms as a, web} from '#/alf'
import {
  Composer,
  type ComposerInternalApi,
  type SubmitRequest,
} from '#/components/Composer'
import {IS_WEB} from '#/env'
import {MediaPasteTarget} from './MediaPasteTarget'

export type PostTextInputRef = {
  focus: () => void
  blur: () => void
  /** Inserts text at the cursor, e.g. from the emoji picker. */
  insert: (text: string) => void
  /**
   * Whether an Escape press should only close the autocomplete. The popover
   * dismisses itself on Escape; this keeps the same press from also asking to
   * close the composer. Consumes the active facet, so the next press goes
   * through.
   */
  maybeClosePopup: () => boolean
}

/**
 * Post text input built on the shared Tapper/Sift composer: mention and emoji
 * autocomplete, link facets, and image paste. The thread store holds the
 * text; this input is uncontrolled and seeded from `initialText`.
 */
export function PostTextInput({
  ref,
  header,
  initialText,
  placeholder,
  autoFocus,
  isActive,
  forceMinHeight,
  hasRightPadding,
  accessibilityLabel,
  accessibilityHint,
  onChange,
  onFocus,
  onNewLink,
  onPhotoPasted,
  onError,
  onPressPublish,
}: {
  ref?: React.Ref<PostTextInputRef>
  header?: React.ReactNode
  initialText: string
  placeholder: string
  autoFocus: boolean
  isActive: boolean
  /** Web: give an active text-only post room to type into. */
  forceMinHeight: boolean
  /** Leaves room for the delete button in threads. */
  hasRightPadding: boolean
  accessibilityLabel: string
  accessibilityHint: string
  onChange: (text: string) => void
  onFocus: () => void
  onNewLink: (uri: string) => void
  onPhotoPasted: (uri: string) => void
  onError: (message: string) => void
  onPressPublish: () => void
}) {
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const apiRef = useRef<ComposerInternalApi>(null)
  const activeFacet = useRef<TapperActiveFacet | null>(null)

  /*
   * The Composer also closes its popover on blur without reporting a new
   * active facet. Mirror that, or clicking Cancel on web is swallowed by
   * `maybeClosePopup`.
   */
  const clearActiveFacet = () => {
    activeFacet.current = null
  }

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    blur: () => inputRef.current?.blur(),
    insert: text => apiRef.current?.insert(text),
    maybeClosePopup: () => {
      // Only web Escape needs this; on native, Cancel/Back should go through.
      if (!IS_WEB) return false
      if (!activeFacet.current || activeFacet.current.type === 'url') {
        return false
      }
      activeFacet.current = null
      return true
    },
  }))

  const onRequestSubmit = (request: SubmitRequest) => {
    if (request.platform !== 'web') return
    if (request.metaKey || request.nativeEvent.ctrlKey) {
      request.nativeEvent.preventDefault()
      onPressPublish()
    }
  }

  /*
   * The input sizes to its text, but the post area can be taller (e.g. a
   * text-only last post fills the composer). Tapping that space focuses the
   * input, like the old full-height input did.
   */
  return (
    <Pressable
      accessible={false}
      onPress={() => inputRef.current?.focus()}
      style={[a.flex_1, a.pl_md, hasRightPadding && a.pr_4xl]}>
      {header}
      <MediaPasteTarget
        isActive={isActive}
        onPhotoPasted={onPhotoPasted}
        onError={onError}>
        <Composer
          ref={
            inputRef as React.RefObject<React.ComponentRef<typeof TextInput>>
          }
          internalApiRef={apiRef}
          testID="composerTextInput"
          label={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          placeholder={placeholder}
          defaultValue={initialText}
          autoFocus={autoFocus}
          autoCapitalize="sentences"
          contentTextStyle={[a.text_lg]}
          contentPaddingStyle={{paddingTop: 4, paddingBottom: 4}}
          outerStyle={[web({minHeight: forceMinHeight ? 140 : undefined})]}
          onFocus={onFocus}
          onBlur={clearActiveFacet}
          onChange={onChange}
          onActiveFacet={facet => {
            activeFacet.current = facet
          }}
          onFacetCommitted={facet => {
            if (facet.type === 'url') onNewLink(facet.value)
          }}
          onRequestSubmit={onRequestSubmit}
          autocompletePlacement="bottom-start"
        />
      </MediaPasteTarget>
    </Pressable>
  )
}
