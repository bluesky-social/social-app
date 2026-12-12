import {useEffect, useId, useState} from 'react'
import {useAnimatedReaction} from 'react-native-reanimated'
import {scheduleOnRN} from 'react-native-worklets'
import {useIsFocused} from '@react-navigation/native'

import {getCurrentState, onAppStateChange} from '#/lib/appState'
import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {useAutoplayDisabled} from '#/state/preferences'
import {useShellLayout} from '#/state/shell/shell-layout'
import {useLightboxIsOpenSharedValue} from '#/components/Lightbox/state'
import {
  createVideoPreloadViewability,
  type ViewabilityConfigCallbackPair,
} from './queue'
import {createVideoScopeController} from './scope'

/**
 * Gives a feed its own video scope and keeps the scope's preload queue,
 * enabled state and activation insets up to date. Pass `scope` to
 * `FeedVideoScopeProvider` around the list, and `viewabilityPairs` to the
 * list.
 *
 * The scope is enabled while the feed's screen (and page) is focused, the app
 * isn't in the background and the lightbox is closed. While it's disabled, or
 * autoplay is off, its preload queue is empty.
 */
export function useFeedVideoPreload<Row>({
  rows,
  getVideos,
  isFocused,
  activationInsetTop,
}: {
  rows: readonly Row[]
  /** The row's video URLs in on-screen order, without hidden media. */
  getVideos: (row: Row) => readonly string[]
  /** Whether the feed's page is the selected one, for feeds in a pager. */
  isFocused: boolean
  /** How much of the top of the list is covered by a header drawn over it. */
  activationInsetTop: number
}): {
  scope: string | undefined
  viewabilityPairs: ViewabilityConfigCallbackPair[] | undefined
} {
  const id = useId()
  const [controller] = useState(() => createVideoScopeController(`feed${id}`))
  const getRows = useNonReactiveCallback(() => rows)
  const getRowVideos = useNonReactiveCallback(getVideos)
  const [viewability] = useState(() =>
    createVideoPreloadViewability({
      getRows,
      getVideos: getRowVideos,
      onQueue: queue => controller.update({queue}),
    }),
  )
  // FlatList requires the same array for its whole life.
  const [viewabilityPairs] = useState(() => [viewability.pair])

  // Declared first, so a remount resends everything after clearing.
  useEffect(() => {
    return () => controller.clear()
  }, [controller])

  const isScreenFocused = useIsFocused()
  const autoplayDisabled = useAutoplayDisabled()
  useEffect(() => {
    controller.update({
      isFocused: isScreenFocused && isFocused,
      autoplayDisabled,
      insetTop: activationInsetTop,
    })
  }, [
    controller,
    isScreenFocused,
    isFocused,
    autoplayDisabled,
    activationInsetTop,
  ])

  useEffect(() => {
    /*
     * Only the background counts: iOS goes `inactive` for Control Center and
     * incoming call banners, and dropping the queue then would throw away
     * prepared players the reader is about to come back to.
     */
    controller.update({isForeground: getCurrentState() !== 'background'})
    const sub = onAppStateChange(state => {
      controller.update({isForeground: state !== 'background'})
    })
    return () => sub.remove()
  }, [controller])

  // Shared values, so the feed doesn't re-render when these change.
  const setCovered = (isCovered: boolean) => controller.update({isCovered})
  const isLightboxOpen = useLightboxIsOpenSharedValue()
  useAnimatedReaction(
    () => isLightboxOpen?.get() ?? false,
    (isOpen, prev) => {
      if (isOpen !== prev) scheduleOnRN(setCovered, isOpen)
    },
  )
  // The bottom bar is drawn over the screen. It measures itself into this.
  const setInsetBottom = (insetBottom: number) =>
    controller.update({insetBottom})
  const {footerHeight} = useShellLayout()
  useAnimatedReaction(
    () => footerHeight.get(),
    (height, prev) => {
      if (height !== prev) scheduleOnRN(setInsetBottom, height)
    },
  )

  // New rows (e.g. the next page) can change what's ahead without scrolling.
  useEffect(() => {
    viewability.refresh()
  }, [viewability, rows])

  return {scope: controller.scope, viewabilityPairs}
}
