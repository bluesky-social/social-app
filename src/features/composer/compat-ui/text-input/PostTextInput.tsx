import {
  createContext,
  useContext,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import {Pressable, type TextInput, type View} from 'react-native'
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from 'react-native-safe-area-context'
import {type TapperActiveFacet} from '@bsky.app/tapper'

import {atoms as a, web} from '#/alf'
import {
  Composer,
  type ComposerInternalApi,
  type SubmitRequest,
} from '#/components/Composer'
import {IS_IOS, IS_IPAD, IS_WEB} from '#/env'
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

type ViewRef = React.RefObject<React.ComponentRef<typeof View> | null>

/**
 * What the mention popover must stay within on native: from the top of
 * `top` (the top bar, at the top of the sheet or below the status bar) to the
 * bottom of `bottom` (the footer, which sits on the keyboard's top edge).
 * Measured in the same coordinates as the input, which screen-space keyboard
 * metrics are not inside the iOS modal.
 */
export const AutocompleteBoundsContext = createContext<{
  top: ViewRef
  bottom: ViewRef
} | null>(null)

/** Matches the offset the shared Composer gives Sift. */
const AUTOCOMPLETE_OFFSET = a.p_sm.padding

type AutocompleteLayout = {
  placement: 'bottom-start' | 'top-start'
  maxHeight?: number
}

function measureInWindow(node: {
  measureInWindow: (
    cb: (x: number, y: number, width: number, height: number) => void,
  ) => void
}) {
  return new Promise<{y: number; height: number}>(resolve => {
    node.measureInWindow((_x, y, _width, height) => resolve({y, height}))
  })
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
  const autocompleteBounds = useContext(AutocompleteBoundsContext)
  const insets = useSafeAreaInsets()
  const [autocompleteLayout, setAutocompleteLayout] =
    useState<AutocompleteLayout>({placement: 'bottom-start'})

  /*
   * Native only: open the popover on whichever side of the input has room,
   * capped to the visible area. Web keeps Sift's window-based positioning.
   */
  const updateAutocompleteLayout = async () => {
    const input = inputRef.current
    const top = autocompleteBounds?.top.current
    const bottom = autocompleteBounds?.bottom.current
    if (IS_WEB || !input || !top || !bottom) return
    const [inputRect, topRect, bottomRect] = await Promise.all([
      measureInWindow(input),
      measureInWindow(top),
      measureInWindow(bottom),
    ])
    const below =
      bottomRect.y +
      bottomRect.height -
      (inputRect.y + inputRect.height) -
      // gap from the input, and the same gap above the keyboard
      AUTOCOMPLETE_OFFSET * 2
    const above = inputRect.y - topRect.y - AUTOCOMPLETE_OFFSET * 2
    const placement = below >= above ? 'bottom-start' : 'top-start'
    const maxHeight = Math.max(
      Math.floor(placement === 'bottom-start' ? below : above),
      0,
    )
    setAutocompleteLayout(prev =>
      prev.placement === placement && prev.maxHeight === maxHeight
        ? prev
        : {placement, maxHeight},
    )
  }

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
        {/*
         * Sift caps a popover above the input at the window's top inset, but
         * the iPhone sheet sits below the status bar and is measured from its
         * own top. (iPad already gets sheet-relative insets from the shell.)
         */}
        <SafeAreaInsetsContext
          value={IS_IOS && !IS_IPAD ? {...insets, top: 0} : insets}>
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
              if (facet && facet.type !== 'url') void updateAutocompleteLayout()
            }}
            onFacetCommitted={facet => {
              if (facet.type === 'url') onNewLink(facet.value)
            }}
            onRequestSubmit={onRequestSubmit}
            autocompletePlacement={autocompleteLayout.placement}
            autocompleteMaxHeight={autocompleteLayout.maxHeight}
          />
        </SafeAreaInsetsContext>
      </MediaPasteTarget>
    </Pressable>
  )
}
