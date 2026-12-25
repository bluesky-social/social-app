import {useLayoutEffect, useRef} from 'react'
import {GestureDetector, usePanGesture} from 'react-native-gesture-handler'
import Animated, {
  type AnimatedRef,
  measure,
  Reanimated3DefaultSpringConfig,
  scrollTo,
  type SharedValue,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import {scheduleOnRN} from 'react-native-worklets'

import {useHaptics} from '#/lib/haptics'
import {atoms as a, useTheme, web} from '#/alf'
import {DotGrid2x3_Stroke2_Corner0_Rounded as GripIcon} from '#/components/icons/DotGrid'
import {IS_IOS} from '#/env'

/**
 * Drag-to-reorder list. Items are absolutely positioned in a fixed-height
 * container and animated via Reanimated shared values on the UI thread.
 *
 * All positioning is driven by a `slots` map (key → index) and translateY
 * (no discrete `top` changes). On drag end the new slot assignment is
 * computed on the UI thread first, then React state is updated via scheduleOnRN.
 *
 * See SortableList.web.tsx for the web implementation using pointer events.
 */

interface SortableListProps<T> {
  data: T[]
  keyExtractor: (item: T) => string
  renderItem: (item: T, dragHandle: React.ReactNode) => React.ReactNode
  onReorder: (data: T[]) => void
  onDragStart?: () => void
  onDragEnd?: () => void
  /** Fixed row height used for position math. */
  itemHeight: number
  /** Ref to the parent Animated.ScrollView for auto-scroll. */
  scrollRef?: AnimatedRef<Animated.ScrollView>
  /** Scroll offset shared value from useScrollOffset. */
  scrollOffset?: SharedValue<number>
}

const AUTO_SCROLL_THRESHOLD = 50
const AUTO_SCROLL_SPEED = 4
const SHADOW_OFFSET = {width: 0, height: 1}

/**
 * Bundled into a single shared value so all fields update atomically
 * in one set() call on the UI thread.
 */
interface DragState {
  /** Maps each item key to its current slot index. */
  slots: Record<string, number>
  /** Key of the item being dragged, or '' when idle. */
  activeKey: string
  /** Slot the active item started in. */
  dragStartSlot: number
}

export function SortableList<T>({
  data,
  keyExtractor,
  renderItem,
  onReorder,
  onDragStart,
  onDragEnd,
  itemHeight,
  scrollRef,
  scrollOffset,
}: SortableListProps<T>) {
  const t = useTheme()
  const state = useSharedValue<DragState>({
    slots: slotsFor(data, keyExtractor),
    activeKey: '',
    dragStartSlot: -1,
  })
  const dragY = useSharedValue(0)

  // Auto-scroll shared values
  const scrollCompensation = useSharedValue(0)
  const isGestureActive = useSharedValue(false)
  // We track scroll position ourselves because scrollOffset.get() lags
  // by one frame after scrollTo(), causing a feedback loop where the
  // frame callback keeps thinking the item is at the edge.
  const trackedScrollY = useSharedValue(0)

  // For measuring list position within scroll content
  const listRef = useAnimatedRef<Animated.View>()
  const listContentOffset = useSharedValue(0)
  const viewportHeight = useSharedValue(0)
  const measureDone = useSharedValue(false)

  // Sync slots when data changes externally (e.g. pin/unpin).
  // Skip after our own reorder — the worklet already set correct slots
  // on the UI thread, and a redundant JS-side set() would be wasteful.
  const skipSyncForKeys = useRef<string | null>(null)
  const currentKeys = data.map(item => keyExtractor(item)).join(',')
  useLayoutEffect(() => {
    const skipFor = skipSyncForKeys.current
    skipSyncForKeys.current = null
    // Only when the data is exactly our reorder; a change that lands with it needs a sync
    if (skipFor === currentKeys) return
    state.set({
      slots: slotsFor(data, keyExtractor),
      activeKey: '',
      dragStartSlot: -1,
    })
    dragY.set(0)
  }, [currentKeys, data, keyExtractor, state, dragY])

  /*
   * The drop's worklet holds the handleReorder from the render when the
   * finger lifted, so read the data through a ref to see any change made
   * while the drop animated.
   */
  const latestData = useRef(data)
  useLayoutEffect(() => {
    latestData.current = data
  }, [data])

  const handleReorder = (sortedKeys: string[]) => {
    const data = latestData.current
    const keys = data.map(item => keyExtractor(item))
    if (
      sortedKeys.length !== keys.length ||
      keys.some(key => !sortedKeys.includes(key))
    ) {
      /*
       * The data changed while the drop animated, so this order is stale.
       * Drop it and resync, since the worklet may have set its slots after
       * the data change already synced them.
       */
      state.set({
        slots: slotsFor(data, keyExtractor),
        activeKey: '',
        dragStartSlot: -1,
      })
      dragY.set(0)
      onDragEnd?.()
      return
    }
    skipSyncForKeys.current = sortedKeys.join(',')
    const byKey = new Map(data.map(item => [keyExtractor(item), item]))
    onReorder(sortedKeys.map(key => byKey.get(key)!))
    onDragEnd?.()
  }

  // Auto-scroll: runs every frame while a gesture is active.
  useFrameCallback(() => {
    if (!isGestureActive.get()) return
    if (!scrollRef || !scrollOffset) return

    const s = state.get()
    if (s.activeKey === '') return

    // Measure list and scroll view on first frame of drag.
    // Use scrollOffset here (only once) since no lag has occurred yet.
    if (!measureDone.get()) {
      const scrollM = measure(
        scrollRef as unknown as AnimatedRef<Animated.View>,
      )
      const listM = measure(listRef)
      if (!scrollM || !listM) return
      trackedScrollY.set(scrollOffset.get())
      listContentOffset.set(listM.pageY - scrollM.pageY + trackedScrollY.get())
      viewportHeight.set(scrollM.height)
      measureDone.set(true)
    }

    const startSlot = s.dragStartSlot
    const currentDragY = dragY.get()

    // Use trackedScrollY (not scrollOffset) to avoid the one-frame lag
    // after scrollTo() that causes a feedback loop.
    const scrollY = trackedScrollY.get()

    // Item position relative to scroll viewport top.
    const itemContentY =
      listContentOffset.get() + startSlot * itemHeight + currentDragY
    const itemViewportY = itemContentY - scrollY
    const itemBottomViewportY = itemViewportY + itemHeight

    let scrollDelta = 0
    if (itemViewportY < AUTO_SCROLL_THRESHOLD) {
      scrollDelta = -AUTO_SCROLL_SPEED
    } else if (
      itemBottomViewportY >
      viewportHeight.get() - AUTO_SCROLL_THRESHOLD
    ) {
      scrollDelta = AUTO_SCROLL_SPEED
    }

    if (scrollDelta === 0) return

    // Don't scroll if the item is already at a list boundary.
    const effectiveSlotPos =
      (startSlot * itemHeight + currentDragY) / itemHeight
    if (scrollDelta < 0 && effectiveSlotPos <= 0) return
    if (scrollDelta > 0 && effectiveSlotPos >= data.length - 1) return

    // Don't scroll past the top.
    if (scrollDelta < 0 && scrollY <= 0) return

    const newScrollY = Math.max(0, scrollY + scrollDelta)
    scrollTo(scrollRef, 0, newScrollY, false)
    trackedScrollY.set(newScrollY)
    scrollCompensation.set(scrollCompensation.get() + (newScrollY - scrollY))
  })

  /*
   * Render in data order, so keyboard focus and assistive tech follow the
   * on-screen order. Rows are positioned by translateY, which focus order
   * ignores. This means React reorders native child views after a drop, which
   * has caused a visual flash on Android in the past.
   */
  return (
    <Animated.View
      ref={listRef}
      style={[{height: data.length * itemHeight}, t.atoms.bg_contrast_25]}>
      {data.map(item => {
        const key = keyExtractor(item)
        return (
          <SortableItem
            key={key}
            item={item}
            itemKey={key}
            itemCount={data.length}
            itemHeight={itemHeight}
            state={state}
            dragY={dragY}
            scrollCompensation={scrollCompensation}
            isGestureActive={isGestureActive}
            measureDone={measureDone}
            renderItem={renderItem}
            onCommitReorder={handleReorder}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
        )
      })}
    </Animated.View>
  )
}

function SortableItem<T>({
  item,
  itemKey,
  itemCount,
  itemHeight,
  state,
  dragY,
  scrollCompensation,
  isGestureActive,
  measureDone,
  renderItem,
  onCommitReorder,
  onDragStart,
  onDragEnd,
}: {
  item: T
  itemKey: string
  itemCount: number
  itemHeight: number
  state: SharedValue<DragState>
  dragY: SharedValue<number>
  scrollCompensation: SharedValue<number>
  isGestureActive: SharedValue<boolean>
  measureDone: SharedValue<boolean>
  renderItem: (item: T, dragHandle: React.ReactNode) => React.ReactNode
  onCommitReorder: (sortedKeys: string[]) => void
  onDragStart?: () => void
  onDragEnd?: () => void
}) {
  const t = useTheme()
  const {dragStart: playDragStartHaptic, selection: playSelectionHaptic} =
    useHaptics()

  const lastHapticSlot = useSharedValue(-1)

  /**
   * Ends the active drag with its item in newSlot, committing the new order
   * if it moved.
   */
  const finishDrop = (startSlot: number, newSlot: number) => {
    'worklet'
    if (newSlot !== startSlot) {
      // Compute new slots on the UI thread so animated styles
      // reflect final positions before React re-renders.
      const cur = state.get()
      const sorted: string[] = new Array(itemCount)
      for (const key in cur.slots) {
        sorted[cur.slots[key]] = key
      }
      const movedKey = sorted[startSlot]
      sorted.splice(startSlot, 1)
      sorted.splice(newSlot, 0, movedKey)

      const nextSlots: Record<string, number> = {}
      for (let i = 0; i < sorted.length; i++) {
        nextSlots[sorted[i]] = i
      }

      state.set({
        slots: nextSlots,
        activeKey: '',
        dragStartSlot: -1,
      })
      dragY.set(0)
      scheduleOnRN(onCommitReorder, sorted)
    } else {
      const s = state.get()
      state.set({...s, activeKey: '', dragStartSlot: -1})
      dragY.set(0)
      if (onDragEnd) {
        scheduleOnRN(onDragEnd)
      }
    }
  }

  /** The slot the active item would drop into at the current dragY. */
  const getDropSlot = (startSlot: number) => {
    'worklet'
    const rawSlot = Math.round(
      (startSlot * itemHeight + dragY.get()) / itemHeight,
    )
    return Math.max(0, Math.min(rawSlot, itemCount - 1))
  }

  /**
   * Makes this item the one being dragged. Returns false if the item has no
   * slot yet.
   */
  const startDrag = () => {
    'worklet'
    const prev = state.get()
    /*
     * A drop still snapping into place commits when its animation finishes,
     * but resetting dragY below cancels that animation. Commit it now, so a
     * quick second drag doesn't undo the first. The snap only moves toward
     * the target slot, so the current position still rounds to it.
     */
    if (prev.activeKey !== '' && !isGestureActive.get()) {
      finishDrop(prev.dragStartSlot, getDropSlot(prev.dragStartSlot))
    }
    const s = state.get()
    const mySlot = s.slots[itemKey]
    if (mySlot === undefined) {
      return false
    }
    state.set({...s, activeKey: itemKey, dragStartSlot: mySlot})
    dragY.set(0)
    scrollCompensation.set(0)
    isGestureActive.set(true)
    measureDone.set(false)
    lastHapticSlot.set(mySlot)
    if (onDragStart) {
      scheduleOnRN(onDragStart)
    }
    scheduleOnRN(playDragStartHaptic)
    return true
  }

  const gesture = usePanGesture({
    onActivate: () => {
      'worklet'
      startDrag()
    },
    onUpdate: e => {
      'worklet'
      const activeKey = state.get().activeKey
      if (activeKey !== itemKey) {
        /*
         * RNGH v3 can deliver updates for a pan whose drag we already reset
         * in onFinalize, without activating it again. Seen with Maestro's
         * synthetic swipes on the iOS simulator, possibly because raising the
         * item's zIndex cancels the pan right after it activates. Pick the
         * drag back up, unless another item owns it.
         */
        if (activeKey !== '' || !startDrag()) {
          return
        }
      }
      const startSlot = state.get().dragStartSlot
      const minY = -startSlot * itemHeight
      const maxY = (itemCount - 1 - startSlot) * itemHeight
      // Include scroll compensation so the item tracks with auto-scroll.
      const effectiveY = e.translationY + scrollCompensation.get()
      const clampedY = Math.max(minY, Math.min(effectiveY, maxY))
      dragY.set(clampedY)

      const currentSlot = Math.round(
        (startSlot * itemHeight + clampedY) / itemHeight,
      )
      const clampedSlot = Math.max(0, Math.min(currentSlot, itemCount - 1))
      if (clampedSlot !== lastHapticSlot.get()) {
        lastHapticSlot.set(clampedSlot)
        scheduleOnRN(playSelectionHaptic)
      }
    },
    onDeactivate: () => {
      'worklet'
      // Stop auto-scroll BEFORE the snap animation.
      isGestureActive.set(false)
      /*
       * Only the item being dragged may commit. Committing while idle
       * (dragStartSlot -1) would move sorted[-1], an undefined key, into the
       * new order.
       */
      if (state.get().activeKey !== itemKey) {
        return
      }
      const startSlot = state.get().dragStartSlot
      const newSlot = getDropSlot(startSlot)
      const snapOffset = (newSlot - startSlot) * itemHeight

      // Animate to the target slot, then commit.
      dragY.set(
        withTiming(snapOffset, {duration: 200}, finished => {
          // When interrupted, e.g. by a new drag, the interrupter settles the drop
          if (finished) {
            finishDrop(startSlot, newSlot)
          }
        }),
      )
    },
    // Reset if the gesture is cancelled without onDeactivate firing.
    onFinalize: () => {
      'worklet'
      isGestureActive.set(false)
      if (state.get().activeKey === itemKey && dragY.get() === 0) {
        const s = state.get()
        state.set({...s, activeKey: '', dragStartSlot: -1})
        if (onDragEnd) {
          scheduleOnRN(onDragEnd)
        }
      }
    },
  })

  /*
   * All vertical positioning is via translateY (no `top`), so items animate
   * from their current position to the new slot instead of jumping.
   *
   * The values below are derived so each one only changes when it has to: the
   * dragged item follows the finger every frame, but the other items only
   * start an animation when the dragged item crosses into another slot, and
   * the scale and shadow only when an item is picked up or dropped. The style
   * reads these values and returns no animations of its own, so it only
   * updates the view when one of them changes.
   */
  const dragOverSlot = useDerivedValue(() => {
    const s = state.get()
    if (s.activeKey === '') {
      return -1
    }
    const pos = Math.round(
      (s.dragStartSlot * itemHeight + dragY.get()) / itemHeight,
    )
    return Math.max(0, Math.min(pos, itemCount - 1))
  })
  const activeTranslateY = useDerivedValue(() => {
    const s = state.get()
    return s.activeKey === itemKey
      ? s.dragStartSlot * itemHeight + dragY.get()
      : 0
  })
  const isPlaced = useSharedValue(false)
  const translateY = useDerivedValue(() => {
    const s = state.get()
    const mySlot = s.slots[itemKey]
    if (mySlot === undefined) {
      return 0
    }
    // Active item: follow the finger.
    if (s.activeKey === itemKey) {
      return activeTranslateY.get()
    }
    // Another item is being dragged: shift to make room.
    let offset = 0
    if (s.activeKey !== '') {
      const clampedPos = dragOverSlot.get()
      if (
        s.dragStartSlot < clampedPos &&
        mySlot > s.dragStartSlot &&
        mySlot <= clampedPos
      ) {
        offset = -itemHeight
      } else if (
        s.dragStartSlot > clampedPos &&
        mySlot < s.dragStartSlot &&
        mySlot >= clampedPos
      ) {
        offset = itemHeight
      }
    }
    const target = mySlot * itemHeight + offset
    /*
     * An item added while the list is mounted (e.g. a newly pinned feed)
     * renders before it has a slot, so place it directly the first time it
     * gets one instead of sliding it in from the top. The first run happens
     * on the JS thread during render, so only mark it placed on the UI thread.
     */
    if (!isPlaced.get()) {
      if (_WORKLET) {
        isPlaced.set(true)
      }
      return target
    }
    /*
     * Animating to where the item already is does nothing, so this doesn't
     * move the dropped item, which the snap animation already left at its
     * new slot.
     */
    return withTiming(target, {duration: 200})
  })
  const scale = useDerivedValue(() =>
    state.get().activeKey === itemKey
      ? withSpring(1.03, Reanimated3DefaultSpringConfig)
      : 1,
  )
  // 0 at rest, 1 while dragged. Shadow props must be reset after a drag.
  const shadowProgress = useDerivedValue(() =>
    withSpring(
      state.get().activeKey === itemKey ? 1 : 0,
      Reanimated3DefaultSpringConfig,
    ),
  )

  const animatedStyle = useAnimatedStyle(() => {
    const s = state.get()
    if (s.slots[itemKey] === undefined) {
      return {}
    }
    const shadow = shadowProgress.get()
    return {
      transform: [{translateY: translateY.get()}, {scale: scale.get()}],
      zIndex: s.activeKey === itemKey ? 999 : 0,
      ...(IS_IOS
        ? {
            shadowColor: '#000',
            shadowOffset: SHADOW_OFFSET,
            shadowOpacity: 0.08 * shadow,
            shadowRadius: 4 * shadow,
          }
        : {
            elevation: 3 * shadow,
          }),
    }
  })

  const dragHandle = (
    <GestureDetector gesture={gesture}>
      <Animated.View
        testID="feed-drag-handle"
        style={[
          a.justify_center,
          a.align_center,
          a.px_sm,
          a.py_md,
          web({cursor: 'grab'}),
        ]}
        hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
        <GripIcon
          size="lg"
          fill={t.atoms.text_contrast_medium.color}
          style={web({pointerEvents: 'none'})}
        />
      </Animated.View>
    </GestureDetector>
  )

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: itemHeight,
        },
        animatedStyle,
      ]}>
      {renderItem(item, dragHandle)}
    </Animated.View>
  )
}

/** Each item's slot, in data order. */
function slotsFor<T>(data: T[], keyExtractor: (item: T) => string) {
  return Object.fromEntries(data.map((item, i) => [keyExtractor(item), i]))
}
