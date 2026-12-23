/*
 * Web shell for the compat composer: a DOM scroll container with
 * scroll-linked borders, a sticky footer for threads, and browser gesture
 * handling. The modal, focus trap, and dismissal live in
 * `#/view/shell/Composer.web.tsx`. The native shell is `Composer.tsx`.
 */
import {Fragment, useEffect, useRef, useState} from 'react'
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'

import {type ComposerOpts} from '#/state/shell/composer'
import {atoms as a, useTheme, web} from '#/alf'
import {IS_WEB_SAFARI} from '#/env'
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
      <WebComposer />
    </ComposerRoot>
  )
}

function WebComposer() {
  const t = useTheme()
  const c = useComposer()
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null)

  useEffect(() => {
    /*
     * Safari ignores `overscroll-behavior`, so horizontal trackpad swipes over
     * the composer (e.g. on a quote post) can still trigger the browser's
     * back/forward navigation gesture. Suppress predominantly-horizontal wheel
     * events so the history-nav gesture never fires. Chrome and Firefox are
     * covered by the `overscrollBehaviorX: 'contain'` style below.
     */
    if (!IS_WEB_SAFARI) return
    const el =
      scrollViewRef.current?.getScrollableNode() as unknown as HTMLElement | null
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
    }
    el.addEventListener('wheel', onWheel, {passive: false})
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const isLastThreadedPost =
    c.postIds.length > 1 && c.activePostIndex === c.postIds.length - 1
  const {onScroll, onContentSizeChange, onLayout, atTop, atBottom} =
    useScrollEdges({scrollViewRef, stickyBottom: isLastThreadedPost})

  const borderColor = t.atoms.border_contrast_medium.borderColor
  const topBarStyle = [
    styles.topBar,
    {borderColor: atTop ? 'transparent' : borderColor},
  ]
  const bottomBarStyle = [
    styles.bottomBar,
    {borderColor: atBottom ? 'transparent' : borderColor},
  ]

  /* In a thread, the footer sticks to the bottom of the active post. */
  const isFooterSticky = c.postIds.length > 1
  const footer = <ComposerFooterArea bottomBarStyle={bottomBarStyle} />

  return (
    <View testID="composePostView" style={a.flex_1}>
      <View style={a.flex_1} aria-modal>
        <ComposerTopBar style={topBarStyle}>
          <AltTextReminder />
          <ErrorBanner />
        </ComposerTopBar>

        <ScrollView
          ref={scrollViewRef}
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={a.flex_grow}
          style={[
            a.flex_1,
            web({
              scrollbarGutter: 'stable',
              scrollbarColor: `${t.palette.contrast_200} transparent`,
              // Prevent horizontal trackpad swipes from triggering the
              // browser's back/forward overscroll-navigation gesture.
              overscrollBehaviorX: 'contain',
            }),
          ]}
          keyboardShouldPersistTaps="always"
          onContentSizeChange={onContentSizeChange}
          onLayout={onLayout}>
          {c.replyTo ? <ComposerReplyTo replyTo={c.replyTo} /> : undefined}
          {c.postIds.map((postId, index) => (
            <Fragment key={postId}>
              <ComposerPost postId={postId} index={index} />
              {isFooterSticky && postId === c.activePostId && (
                <View style={styles.stickyFooter}>{footer}</View>
              )}
            </Fragment>
          ))}
        </ScrollView>
        {!isFooterSticky && footer}
      </View>

      <ComposerPrompts />
    </View>
  )
}

/**
 * Tracks whether the scroll container is at its top and bottom edges, for
 * the bar borders, and keeps the last post of a thread in view as it grows.
 */
function useScrollEdges({
  scrollViewRef,
  stickyBottom,
}: {
  scrollViewRef: React.RefObject<React.ComponentRef<typeof ScrollView> | null>
  stickyBottom: boolean
}) {
  const metrics = useRef({offset: 0, contentHeight: 0, viewportHeight: 0})
  const [atTop, setAtTop] = useState(true)
  const [atBottom, setAtBottom] = useState(true)

  const update = () => {
    const {offset, contentHeight, viewportHeight} = metrics.current
    setAtTop(offset <= 0)
    setAtBottom(contentHeight - offset - 5 <= viewportHeight)
  }

  const onScroll = (evt: NativeSyntheticEvent<NativeScrollEvent>) => {
    const {contentOffset, contentSize, layoutMeasurement} = evt.nativeEvent
    metrics.current = {
      offset: contentOffset.y,
      contentHeight: contentSize.height,
      viewportHeight: layoutMeasurement.height,
    }
    update()
  }

  const onContentSizeChange = (_width: number, height: number) => {
    const {offset, contentHeight, viewportHeight} = metrics.current
    const isFairlyCloseToBottom = contentHeight - offset - 100 <= viewportHeight
    metrics.current.contentHeight = height
    update()
    if (stickyBottom && height > contentHeight && isFairlyCloseToBottom) {
      scrollViewRef.current?.scrollToEnd({animated: true})
    }
  }

  const onLayout = (evt: LayoutChangeEvent) => {
    metrics.current.viewportHeight = evt.nativeEvent.layout.height
    update()
  }

  return {onScroll, onContentSizeChange, onLayout, atTop, atBottom}
}

const styles = StyleSheet.create({
  topBar: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    ...web({transition: 'border-color 0.2s'}),
  },
  bottomBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    ...web({transition: 'border-color 0.2s'}),
  },
  stickyFooter: web({
    position: 'sticky',
    bottom: 0,
  }),
})
