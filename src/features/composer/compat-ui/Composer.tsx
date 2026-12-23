/*
 * Native shell for the compat composer: keyboard avoidance, safe areas, the
 * scroll container and its scroll-linked borders, and hardware back. The web
 * shell is `Composer.web.tsx`; both render the shared UI from `shared.tsx`.
 */
import {useEffect, useRef} from 'react'
import {
  BackHandler,
  Keyboard,
  type LayoutChangeEvent,
  StyleSheet,
  View,
} from 'react-native'
import {KeyboardAvoidingView} from 'react-native-keyboard-controller'
import Animated, {
  type AnimatedRef,
  interpolateColor,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context'
import {scheduleOnUI} from 'react-native-worklets'
import {BottomSheetPortalProvider} from '@bsky.app/bottom-sheet'

import {useAppState} from '#/lib/appState'
import {useDialogStateControlContext} from '#/state/dialogs'
import {type ComposerOpts} from '#/state/shell/composer'
import {atoms as a, useTheme} from '#/alf'
import * as Portal from '#/components/Portal'
import {IS_ANDROID, IS_IOS, IS_IPAD, IS_LIQUID_GLASS} from '#/env'
import {ComposerReplyTo} from '#/features/composer/compat-ui/ComposerReplyTo'
import {
  type CancelRef,
  ComposerRoot,
  useComposer,
} from '#/features/composer/compat-ui/session'
import {
  AltTextReminder,
  ComposerFooterArea,
  ComposerPost,
  ComposerPrompts,
  ComposerTopBar,
  ErrorBanner,
} from '#/features/composer/compat-ui/shared'
import {AutocompleteBoundsContext} from '#/features/composer/compat-ui/text-input/PostTextInput'

export {
  type CancelRef,
  useComposerCancelRef,
} from '#/features/composer/compat-ui/session'

export function ComposePost({
  cancelRef,
  ...opts
}: ComposerOpts & {
  cancelRef?: React.RefObject<CancelRef | null>
}) {
  return (
    <ComposerRoot opts={opts} cancelRef={cancelRef}>
      <NativeComposer />
    </ComposerRoot>
  )
}

function NativeComposer() {
  const c = useComposer()
  const insets = useSafeAreaInsets()
  const {closeAllDialogs} = useDialogStateControlContext()

  useHideKeyboardOnBackground()

  // On Android, pressing Back should ask confirmation.
  useEffect(() => {
    if (!IS_ANDROID) return
    const backHandler = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (closeAllDialogs()) return true
        c.onPressCancel()
        return true
      },
    )
    return () => backHandler.remove()
  }, [c, closeAllDialogs])

  const scrollViewRef = useAnimatedRef<Animated.ScrollView>()
  const isLastThreadedPost =
    c.postIds.length > 1 && c.activePostIndex === c.postIds.length - 1
  const {
    scrollHandler,
    onScrollViewContentSizeChange,
    onScrollViewLayout,
    topBarAnimatedStyle,
    bottomBarAnimatedStyle,
  } = useScrollTracker({
    scrollViewRef,
    stickyBottom: isLastThreadedPost,
  })

  const keyboardVerticalOffset = useKeyboardVerticalOffset()
  const frame = useSafeAreaFrame()
  const autocompleteTopRef = useRef<React.ComponentRef<typeof View>>(null)
  const autocompleteBottomRef = useRef<React.ComponentRef<typeof View>>(null)

  /*
   * On iOS the composer is a native modal, so popovers portaled to the app
   * root (e.g. mention autocomplete) would render underneath it. Give them an
   * outlet inside the composer instead.
   */
  return (
    <Portal.Provider>
      <AutocompleteBoundsContext
        value={{top: autocompleteTopRef, bottom: autocompleteBottomRef}}>
        <BottomSheetPortalProvider>
          <KeyboardAvoidingView
            testID="composePostView"
            behavior={IS_IOS ? 'padding' : 'height'}
            keyboardVerticalOffset={keyboardVerticalOffset}
            automaticOffset={IS_IPAD}
            style={a.flex_1}>
            <View
              style={[
                a.flex_1,
                {
                  paddingTop: IS_ANDROID || IS_IPAD ? insets.top : 0,
                  paddingBottom: insets.bottom,
                },
              ]}
              aria-modal
              accessibilityViewIsModal>
              <View ref={autocompleteTopRef} collapsable={false}>
                <ComposerTopBar style={topBarAnimatedStyle}>
                  <AltTextReminder />
                  <ErrorBanner />
                </ComposerTopBar>
              </View>

              <Animated.ScrollView
                ref={scrollViewRef}
                onScroll={scrollHandler}
                contentContainerStyle={a.flex_grow}
                style={a.flex_1}
                keyboardShouldPersistTaps="always"
                onContentSizeChange={onScrollViewContentSizeChange}
                onLayout={onScrollViewLayout}>
                {c.replyTo ? (
                  <ComposerReplyTo replyTo={c.replyTo} />
                ) : undefined}
                {c.postIds.map((postId, index) => (
                  <ComposerPost key={postId} postId={postId} index={index} />
                ))}
              </Animated.ScrollView>
              <View ref={autocompleteBottomRef} collapsable={false}>
                <ComposerFooterArea bottomBarStyle={bottomBarAnimatedStyle} />
              </View>
            </View>

            <ComposerPrompts />
          </KeyboardAvoidingView>
        </BottomSheetPortalProvider>
      </AutocompleteBoundsContext>
      {/*
       * Sift places popovers above their anchor with `bottom`, computed from
       * the window height. The iOS sheet is shorter than the window, so match
       * that height here (overhanging the sheet) to keep the math right.
       */}
      <View
        style={[a.absolute, {top: 0, left: 0, right: 0, height: frame.height}]}
        pointerEvents="box-none">
        <Portal.Outlet />
      </View>
    </Portal.Provider>
  )
}

/**
 * Shows the top and bottom bar borders only when content scrolls under them,
 * and keeps the last post of a thread in view as it grows.
 */
function useScrollTracker({
  scrollViewRef,
  stickyBottom,
}: {
  scrollViewRef: AnimatedRef<Animated.ScrollView>
  stickyBottom: boolean
}) {
  const t = useTheme()
  const contentOffset = useSharedValue(0)
  const scrollViewHeight = useSharedValue(Infinity)
  const contentHeight = useSharedValue(0)

  const hasScrolledToTop = useDerivedValue(() =>
    withTiming(contentOffset.get() === 0 ? 1 : 0),
  )

  const hasScrolledToBottom = useDerivedValue(() =>
    withTiming(
      contentHeight.get() - contentOffset.get() - 5 <= scrollViewHeight.get()
        ? 1
        : 0,
    ),
  )

  const showHideBottomBorder = ({
    newContentHeight,
    newContentOffset,
    newScrollViewHeight,
  }: {
    newContentHeight?: number
    newContentOffset?: number
    newScrollViewHeight?: number
  }) => {
    'worklet'
    if (typeof newContentHeight === 'number')
      contentHeight.set(Math.floor(newContentHeight))
    if (typeof newContentOffset === 'number')
      contentOffset.set(Math.floor(newContentOffset))
    if (typeof newScrollViewHeight === 'number')
      scrollViewHeight.set(Math.floor(newScrollViewHeight))
  }

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      'worklet'
      showHideBottomBorder({
        newContentOffset: event.contentOffset.y,
        newContentHeight: event.contentSize.height,
        newScrollViewHeight: event.layoutMeasurement.height,
      })
    },
  })

  const onScrollViewContentSizeChangeUIThread = (newContentHeight: number) => {
    'worklet'
    const oldContentHeight = contentHeight.get()
    let shouldScrollToBottom = false
    if (stickyBottom && newContentHeight > oldContentHeight) {
      const isFairlyCloseToBottom =
        oldContentHeight - contentOffset.get() - 100 <= scrollViewHeight.get()
      if (isFairlyCloseToBottom) {
        shouldScrollToBottom = true
      }
    }
    showHideBottomBorder({newContentHeight})
    if (shouldScrollToBottom) {
      scrollTo(scrollViewRef, 0, newContentHeight, true)
    }
  }

  const onScrollViewContentSizeChange = (_width: number, height: number) => {
    scheduleOnUI(onScrollViewContentSizeChangeUIThread, height)
  }

  const onScrollViewLayout = (evt: LayoutChangeEvent) => {
    showHideBottomBorder({
      newScrollViewHeight: evt.nativeEvent.layout.height,
    })
  }

  const topBarAnimatedStyle = useAnimatedStyle(() => {
    return {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: interpolateColor(
        hasScrolledToTop.get(),
        [0, 1],
        [t.atoms.border_contrast_medium.borderColor, 'transparent'],
      ),
    }
  })
  const bottomBarAnimatedStyle = useAnimatedStyle(() => {
    return {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: interpolateColor(
        hasScrolledToBottom.get(),
        [0, 1],
        [t.atoms.border_contrast_medium.borderColor, 'transparent'],
      ),
    }
  })

  return {
    scrollHandler,
    onScrollViewContentSizeChange,
    onScrollViewLayout,
    topBarAnimatedStyle,
    bottomBarAnimatedStyle,
  }
}

function useKeyboardVerticalOffset() {
  const insets = useSafeAreaInsets()

  /*
   * The KeyboardAvoidingView has bottom padding to avoid being obscured by
   * the safe area when the keyboard is closed. That leaves a gap when the
   * keyboard is open, so subtract the bottom inset.
   */
  let keyboardVerticalOffset = insets.bottom * -1

  // iPad sheets measure their own position via automaticOffset.
  if (IS_IPAD) return keyboardVerticalOffset

  // iOS needs extra offset since the native sheet isn't at the top of the screen
  if (IS_IOS) {
    // they ditched the gap behaviour on 26
    if (IS_LIQUID_GLASS) {
      keyboardVerticalOffset += insets.top
    }

    // iPhone SE
    else if (insets.top === 20) {
      keyboardVerticalOffset += 40
    }

    // all other iPhones on <26
    else {
      keyboardVerticalOffset += insets.top + 10
    }
  }

  return keyboardVerticalOffset
}

function useHideKeyboardOnBackground() {
  const appState = useAppState()

  useEffect(() => {
    if (IS_IOS && appState === 'inactive') {
      Keyboard.dismiss()
    }
  }, [appState])
}
