import {
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  View,
} from 'react-native'
import {useLingui} from '@lingui/react/macro'
import flattenReactChildren from 'react-keyed-flatten-children'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {useA11y} from '#/state/a11y'
import {BlockDrawerGesture} from '#/view/shell/BlockDrawerGesture'
import {atoms as a, web} from '#/alf'
import {Bleed, useGalleryBleed} from '#/components/Gallery/Bleed'
import {ITEM_GAP} from '#/components/Gallery/const'
import {GalleryContext, useGalleryContext} from '#/components/Gallery/context'
import {type GalleryRef} from '#/components/Gallery/types'
import {useKeyboardHandlers} from '#/components/Gallery/useKeyboardHandlers'
import {usePointerHandlers} from '#/components/Gallery/usePointerHandlers'
import {useScrollNavigation} from '#/components/Gallery/useScrollNavigation'
import {
  getIndexForOffset,
  getMaxOffset,
  getOffsetForIndex,
  getRevealOffset,
} from '#/components/Gallery/utils'
import {IS_ANDROID, IS_WEB} from '#/env'

export {Bleed, useGalleryBleed}
export {PageDots} from '#/components/Gallery/PageDots'
export {ITEM_GAP}
export {useGalleryContext}
export type {GalleryRef}

type Size = {width: number; height: number}

/**
 * Props for the element in a carousel slide that should receive keyboard
 * focus, for slides that have a specific interactive element (e.g. a
 * `Pressable`). Attach `focusRef` and `tabIndex` to it, and call `onFocus`
 * from its own `onFocus`.
 */
export type ItemFocusProps = {
  focusRef: React.RefCallback<unknown>
  tabIndex: 0 | -1 | undefined
  onFocus: () => void
}

/**
 * Web only: a style for a pressable slide, so it shows the gallery's grab
 * cursor (grabbing mid-drag) instead of a pointer, since dragging anywhere
 * scrolls the gallery. Undefined outside a gallery, or in one with a single
 * slide, which doesn't drag.
 */
export function useItemCursorStyle() {
  const context = useContext(GalleryContext)
  return context && context.itemKeys.length > 1
    ? web({cursor: 'inherit'})
    : undefined
}

const ItemContext = createContext<{
  itemKey: string
  index: number
  /** Whether this is the one slide that is tab-focusable on web */
  isFocusTarget: boolean
  /** Whether to apply a roving tabIndex at all */
  rovingEnabled: boolean
  stretch: boolean
  onItemLayout: (key: string, size: Size) => void
  registerFocusNode: (key: string, node: unknown) => void
  onItemFocus: (index: number) => void
} | null>(null)
ItemContext.displayName = 'GalleryItemContext'

/**
 * A horizontal strip of arbitrary content. Each child must render a
 * `Gallery.Item`. Children own their width and intrinsic height; the strip is
 * as tall as the tallest one. Opt into `stretch` to equalize slide heights.
 *
 * Children are all rendered eagerly, so this is meant for a small number of
 * items rather than an unbounded list.
 */
export function Root({
  children,
  label,
  testID,
  ref,
  onIndexChange,
  stretch = false,
  snapToItems = false,
  footer,
}: {
  children?: React.ReactNode
  /** Optional non-scrolling content with gallery context, such as page dots. */
  footer?: React.ReactNode
  /** Translated accessible label for the whole gallery */
  label: string
  testID?: string
  ref?: React.Ref<GalleryRef>
  /** Stretch slides to the tallest sibling, without imposing child heights. */
  stretch?: boolean
  /** Snap native scrolling to item boundaries. Ignored on web. */
  snapToItems?: boolean
  /**
   * Called when the user navigates to a different item: native swipes, and on
   * web touch scrolling, mouse drags, arrow keys, horizontal wheel or trackpad
   * scrolling, and page-dot navigation that scrolls to a different navigation
   * index. Not called on mount, for `scrollIntoView`, when focus simply lands on
   * an item, or when items are added, removed, or reordered.
   */
  onIndexChange?: (index: number, previousIndex: number) => void
}) {
  const {t: l} = useLingui()
  const {screenReaderEnabled, reduceMotionEnabled} = useA11y()

  const slides = flattenReactChildren(children).filter(isValidElement)
  const keys = slides.map(slide => String(slide.key))
  const keysSignature = keys.join('\u0000')
  const itemCount = keys.length

  const [sizes, setSizes] = useState<Map<string, Size>>(() => new Map())
  const [focusIndex, setFocusIndex] = useState(0)
  const [viewportWidth, setViewportWidth] = useState(0)
  const [pageIndex, setPageIndex] = useState(0)

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const itemWidthsRef = useRef<Map<number, number>>(new Map())
  const focusNodesRef = useRef<Map<string, unknown>>(new Map())
  const currentIndexRef = useRef(0)
  const scrollOffsetRef = useRef(0)
  const userScrollingRef = useRef(false)
  /*
   * Container overflow styles
   *
   * Uses measureLayout to get the Gallery's offset relative to the Bleed
   * ancestor, if any. This is a layout-relative measurement that doesn't
   * depend on scroll position, so it works correctly for off-screen items.
   */
  const {bleedRef} = useGalleryBleed()
  const contentRef = useRef<React.ComponentRef<typeof View>>(null)
  const [contentDims, setContentDims] = useState<{
    x: number
    width: number
    bleedWidth: number
  }>()
  const measure = useNonReactiveCallback(() => {
    const content = contentRef.current
    const bleed = bleedRef.current
    if (content && bleed) {
      content.measureLayout(
        bleed,
        (x, _y, w) => {
          /*
           * Measured against itself rather than with measure(), which on
           * native applies ancestor transforms and would return a scaled width.
           */
          bleed.measureLayout(
            bleed,
            (_bx, _by, bleedWidth) => {
              setContentDims(prev =>
                prev &&
                prev.x === x &&
                prev.width === w &&
                prev.bleedWidth === bleedWidth
                  ? prev
                  : {x, width: w, bleedWidth},
              )
            },
            () => {},
          )
        },
        () => {},
      )
    }
  })
  const bleedWidth = contentDims?.bleedWidth ?? 0
  const isBleeding = bleedWidth > 0
  const insetLeft = isBleeding ? (contentDims?.x ?? 0) : 0
  const insetRight = isBleeding
    ? Math.max(0, bleedWidth - insetLeft - (contentDims?.width ?? 0))
    : 0
  /* End container overflow styles */

  /*
   * The offset math works on indexes, but measurements are stored by key so
   * they follow items through reordering.
   */
  const itemWidths = new Map<number, number>()
  let maxHeight = 0
  keys.forEach((key, index) => {
    const size = sizes.get(key)
    itemWidths.set(index, size?.width ?? 0)
    maxHeight = Math.max(maxHeight, size?.height ?? 0)
  })
  useLayoutEffect(() => {
    itemWidthsRef.current = itemWidths
  })

  const nativeSnapping = snapToItems && !IS_WEB
  let snapToOffsets: number[] | undefined = IS_ANDROID ? [0] : undefined
  if (nativeSnapping) {
    snapToOffsets = [0]
    if (viewportWidth > 0 && keys.every(key => sizes.has(key))) {
      const maxOffset = getMaxOffset(itemWidths, itemCount, viewportWidth)
      for (let index = 1; index < itemCount; index++) {
        const offset = Math.min(getOffsetForIndex(itemWidths, index), maxOffset)
        if (offset !== snapToOffsets.at(-1)) snapToOffsets.push(offset)
      }
    }
  }

  const getScrollNode = () =>
    scrollRef.current?.getScrollableNode() as unknown as HTMLElement | null

  const scrollTo = useNonReactiveCallback(
    ({offset, animated = false}: {offset: number; animated?: boolean}) => {
      scrollRef.current?.scrollTo({x: offset, animated})
    },
  )

  const updatePageForOffset = useNonReactiveCallback((offset: number) => {
    setPageIndex(getIndexForOffset(itemWidthsRef.current, offset, itemCount))
  })

  /** Sync the navigation index without reporting user navigation. */
  const syncIndex = useNonReactiveCallback((index: number) => {
    currentIndexRef.current = index
  })

  const setCurrentIndex = useNonReactiveCallback((index: number) => {
    const prev = currentIndexRef.current
    if (prev === index) return
    syncIndex(index)
    onIndexChange?.(index, prev)
  })

  // Discard measurements and focus refs for items that are no longer mounted.
  useEffect(() => {
    const currentKeys = keysSignature ? keysSignature.split('\u0000') : []
    const present = new Set(currentKeys)
    setSizes(prev => {
      let changed = false
      const next = new Map<string, Size>()
      prev.forEach((size, key) => {
        if (present.has(key)) next.set(key, size)
        else changed = true
      })
      return changed ? next : prev
    })
    focusNodesRef.current.forEach((_node, key) => {
      if (!present.has(key)) focusNodesRef.current.delete(key)
    })
  }, [keysSignature])

  /*
   * Keeps the item the lightbox (or any other consumer) is showing in view.
   * Non-reactive because consumers hold onto it, and the layout can change
   * underneath (e.g. on rotation).
   */
  const scrollIntoView = useNonReactiveCallback((index: number) => {
    if (!Number.isInteger(index) || index < 0 || index >= itemCount) return
    // Web scrolls outside of onScroll (see the web hooks), so read it live.
    const current = IS_WEB
      ? (getScrollNode()?.scrollLeft ?? 0)
      : scrollOffsetRef.current
    const next = getRevealOffset({
      itemWidths: itemWidthsRef.current,
      itemCount,
      index,
      viewportWidth,
      currentOffset: current,
    })
    if (next === current) return
    if (!IS_WEB) {
      /*
       * Sync the index up front so the jump isn't counted as a swipe. Web's
       * index tracks keyboard focus instead, which stays put.
       */
      syncIndex(getIndexForOffset(itemWidthsRef.current, next, itemCount))
    }
    scrollTo({offset: next})
  })

  useImperativeHandle(ref, () => ({scrollIntoView}), [scrollIntoView])

  const onSettle = useNonReactiveCallback((index: number) => {
    setCurrentIndex(index)
    updatePageForOffset(getScrollNode()?.scrollLeft ?? scrollOffsetRef.current)
    if (!IS_WEB) return
    setFocusIndex(index)
    const node = focusNodesRef.current.get(keys[index]) as HTMLElement | null
    // Don't pull focus away from something else on the page
    const active = document.activeElement
    const scrollNode = getScrollNode()
    const focusIsFree =
      !active || active === document.body || !!scrollNode?.contains(active)
    if (focusIsFree) node?.focus?.({preventScroll: true})
  })

  /*
   * Focus landing on an item (e.g. a click right before opening a lightbox)
   * isn't navigation, so this only keeps the keyboard target in sync.
   */
  const onItemFocus = useNonReactiveCallback((index: number) => {
    if (!IS_WEB) return
    syncIndex(index)
    setFocusIndex(index)
  })

  const onItemLayout = useNonReactiveCallback((key: string, size: Size) => {
    setSizes(prev => {
      const existing = prev.get(key)
      if (
        existing &&
        existing.width === size.width &&
        existing.height === size.height
      ) {
        return prev
      }
      const next = new Map(prev)
      next.set(key, size)
      return next
    })
  })

  const registerFocusNode = useNonReactiveCallback(
    (key: string, node: unknown) => {
      if (node) focusNodesRef.current.set(key, node)
      else focusNodesRef.current.delete(key)
    },
  )

  const cancelKeyboardNavigation = useKeyboardHandlers({
    scrollRef,
    itemWidthsRef,
    currentIndexRef,
    scrollTo,
    onSettle,
    itemCount,
    resetKey: keysSignature,
  })

  const cancelPointerNavigation = usePointerHandlers({
    scrollRef,
    itemWidthsRef,
    currentIndexRef,
    scrollTo,
    onSettle,
    itemCount,
    resetKey: keysSignature,
  })

  const stopScrollNavigation = useScrollNavigation({
    scrollRef,
    itemWidthsRef,
    currentIndexRef,
    itemCount,
    resetKey: keysSignature,
    onNavigate: setCurrentIndex,
  })

  const revealIndex = (index: number) => {
    if (!Number.isInteger(index) || index < 0 || index >= itemCount) return
    cancelKeyboardNavigation()
    cancelPointerNavigation()
    stopScrollNavigation()
    const current = getScrollNode()?.scrollLeft ?? 0
    const next = Math.min(
      getOffsetForIndex(itemWidthsRef.current, index),
      getMaxOffset(itemWidthsRef.current, itemCount, viewportWidth),
    )
    // Browser zoom can leave an aligned scroll offset a fraction of a pixel away.
    const isAligned = Math.abs(next - current) < 1
    /* An immediate scroll also stops an earlier smooth scroll at this offset. */
    scrollTo({offset: next, animated: !isAligned && !reduceMotionEnabled})
    if (isAligned) return
    setCurrentIndex(index)
    setFocusIndex(index)
  }

  /*
   * Only count scrolls the user is doing. The rest are programmatic, or the
   * platform adjusting after a layout change, and just keep the index in sync.
   */
  const onScrollOffset = (offsetX: number, isUserScroll: boolean) => {
    scrollOffsetRef.current = offsetX
    const index = getIndexForOffset(itemWidthsRef.current, offsetX, itemCount)
    setPageIndex(index)
    if (isUserScroll) {
      setCurrentIndex(index)
    } else {
      syncIndex(index)
    }
  }

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = e.nativeEvent.contentOffset.x
    if (IS_WEB) {
      scrollOffsetRef.current = offset
      /*
       * Browser touch and trackpad scrolling must update the dots without
       * moving keyboard focus. useScrollNavigation reports it.
       */
      updatePageForOffset(offset)
      return
    }
    onScrollOffset(offset, userScrollingRef.current)
  }

  /*
   * A drag, and any momentum that follows it, are the user. The end events
   * carry the final offset, which is counted before the flag is cleared so a
   * last movement isn't lost to event ordering. Platforms don't agree on
   * whether (or what) velocity is reported, so the drag ending always clears
   * the flag, and momentum beginning sets it again.
   */
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!IS_WEB) onScrollOffset(e.nativeEvent.contentOffset.x, true)
    userScrollingRef.current = false
  }

  const activeFocusIndex = Math.min(focusIndex, Math.max(0, itemCount - 1))
  const endIndex = getIndexForOffset(
    itemWidths,
    getMaxOffset(itemWidths, itemCount, viewportWidth),
    itemCount,
  )
  const rovingEnabled = IS_WEB && !screenReaderEnabled

  return (
    <GalleryContext.Provider
      value={{
        label,
        itemKeys: keys,
        activeIndex: pageIndex,
        endIndex,
        revealIndex,
      }}>
      <View style={a.w_full}>
        <View
          ref={contentRef}
          testID={testID}
          style={[
            a.w_full,
            {
              /* Let the row size itself so stretched measurements cannot lock its height. */
              height: !stretch && maxHeight > 0 ? maxHeight : undefined,
              overflow: 'visible',
            },
          ]}
          onLayout={(e: LayoutChangeEvent) => {
            setViewportWidth(e.nativeEvent.layout.width)
            measure()
          }}>
          <BlockDrawerGesture>
            <ScrollView
              ref={scrollRef}
              role="group"
              aria-roledescription={l`carousel`}
              aria-label={label}
              horizontal
              pagingEnabled={false}
              /*
               * Even without item snapping, Android stretch overscroll must
               * settle back to 0 if it leaves the carousel off the left edge.
               */
              overScrollMode="auto"
              snapToOffsets={snapToOffsets}
              snapToEnd={nativeSnapping}
              decelerationRate={nativeSnapping ? 'fast' : undefined}
              showsHorizontalScrollIndicator={false}
              directionalLockEnabled
              nestedScrollEnabled
              alwaysBounceVertical={false}
              scrollEventThrottle={16}
              onScroll={onScroll}
              onScrollBeginDrag={() => {
                userScrollingRef.current = true
              }}
              onScrollEndDrag={onScrollEnd}
              onMomentumScrollBegin={() => {
                userScrollingRef.current = true
              }}
              onMomentumScrollEnd={onScrollEnd}
              style={[
                // Native scroll views grow to fill their parent by default
                {flexGrow: 0},
                isBleeding && {width: bleedWidth, marginLeft: -insetLeft},
                /*
                 * Prevent Chrome/Firefox horizontal swipes from triggering browser
                 * history navigation. Safari ignores overscroll-behavior, so its
                 * wheel listener in usePointerHandlers.web.ts handles this.
                 */
                web({overscrollBehaviorX: 'contain'}),
              ]}
              contentContainerStyle={[
                stretch ? a.align_stretch : a.align_start,
                {
                  gap: ITEM_GAP,
                  paddingLeft: insetLeft,
                  paddingRight: insetRight,
                },
              ]}>
              {slides.map((slide, index) => (
                <ItemContext.Provider
                  key={keys[index]}
                  value={{
                    itemKey: keys[index],
                    index,
                    isFocusTarget: index === activeFocusIndex,
                    rovingEnabled,
                    stretch,
                    onItemLayout,
                    registerFocusNode,
                    onItemFocus,
                  }}>
                  {slide}
                </ItemContext.Provider>
              ))}
            </ScrollView>
          </BlockDrawerGesture>
        </View>
        {footer}
      </View>
    </GalleryContext.Provider>
  )
}

/**
 * One slide. Never imposes a width or height; the root can opt into stretching
 * slides to the tallest sibling. Pass a function as children to receive props for
 * attaching to an interactive element that should be the keyboard focus target
 * for this slide, instead of the slide itself.
 */
export function Item({
  children,
  label,
  testID,
}: {
  children: React.ReactNode | ((focusProps: ItemFocusProps) => React.ReactNode)
  label?: string
  testID?: string
}) {
  const {t: l} = useLingui()
  const ctx = useContext(ItemContext)
  if (!ctx) {
    throw new Error('Gallery.Item must be rendered inside Gallery.Root')
  }
  const {
    itemKey,
    index,
    isFocusTarget,
    rovingEnabled,
    stretch,
    onItemLayout,
    registerFocusNode,
    onItemFocus,
  } = ctx

  const tabIndex = rovingEnabled ? (isFocusTarget ? 0 : -1) : undefined
  const focusRef: React.RefCallback<unknown> = node => {
    registerFocusNode(itemKey, node)
    return () => registerFocusNode(itemKey, null)
  }
  const onFocus = () => onItemFocus(index)

  const renderFocusTarget = typeof children === 'function'

  return (
    <View
      testID={testID}
      collapsable={false}
      role="group"
      aria-roledescription={l`slide`}
      aria-label={label}
      {...(renderFocusTarget
        ? null
        : {
            ref: focusRef,
            tabIndex,
            ...(IS_WEB ? {onFocus} : null),
          })}
      style={[a.flex_shrink_0, stretch ? a.self_stretch : a.self_start]}
      onLayout={(e: LayoutChangeEvent) => {
        const {width, height} = e.nativeEvent.layout
        onItemLayout(itemKey, {width, height})
      }}>
      {renderFocusTarget ? children({focusRef, tabIndex, onFocus}) : children}
    </View>
  )
}
