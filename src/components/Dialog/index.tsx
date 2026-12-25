import {
  forwardRef,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Keyboard,
  type KeyboardEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  type StyleProp,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native'
import {GestureHandlerRootView} from 'react-native-gesture-handler'
import {useReanimatedKeyboardAnimation} from 'react-native-keyboard-controller'
import Animated, {
  type ScrollEvent,
  useAnimatedStyle,
} from 'react-native-reanimated'
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from 'react-native-safe-area-context'
import {scheduleOnRN} from 'react-native-worklets'
import {BottomSheet, BottomSheetSnapPoint} from '@bsky.app/bottom-sheet'
import {
  type BottomSheetPresentationSizeChangeEvent,
  type BottomSheetSnapPointChangeEvent,
  type BottomSheetStateChangeEvent,
} from '@bsky.app/bottom-sheet/src/BottomSheet.types'
import {type BottomSheetNativeComponent} from '@bsky.app/bottom-sheet/src/BottomSheetNativeComponent'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'

import {mergeRefs} from '#/lib/merge-refs'
import {ScrollProvider} from '#/lib/ScrollContext'
import {logger} from '#/logger'
import {useA11y} from '#/state/a11y'
import {useDialogStateControlContext} from '#/state/dialogs'
import {List, type ListMethods, type ListProps} from '#/view/com/util/List'
import {
  android,
  atoms as a,
  BreakpointWidthContext,
  ios,
  platform,
  tokens,
  useTheme,
} from '#/alf'
import {useThemeName} from '#/alf/util/useColorModeTheme'
import {
  Context,
  useDialogContext,
  useQueuedOpen,
} from '#/components/Dialog/context'
import {
  getDialogSourceViewTag,
  getNativeViewTag,
} from '#/components/Dialog/sourceViewTag'
import {
  type DialogControlOpenOptions,
  type DialogControlProps,
  type DialogControlRefProps,
  type DialogInnerProps,
  type DialogOuterProps,
} from '#/components/Dialog/types'
import {createInput} from '#/components/forms/TextField'
import {useOnKeyboard} from '#/components/hooks/useOnKeyboard'
import {IS_ANDROID, IS_IOS, IS_LIQUID_GLASS} from '#/env'

export {useDialogContext, useDialogControl} from '#/components/Dialog/context'
export * from '#/components/Dialog/shared'
export * from '#/components/Dialog/types'
export * from '#/components/Dialog/utils'

export const Input = createInput(TextInput)

/**
 * Renders nothing until the first `control.open()`, then mounts the sheet and
 * keeps it mounted. Feed rows render several dialogs and menus each, and
 * almost all of them are never opened.
 */
export function Outer(props: React.PropsWithChildren<DialogOuterProps>) {
  const {control, nativeOptions} = props
  const body = useRef<DialogControlRefProps>(null)
  const [initialOpen, setInitialOpen] = useState<{
    options: DialogControlOpenOptions
  }>()

  useImperativeHandle(
    control.ref,
    () => ({
      open: options => {
        if (body.current) {
          body.current.open(options)
          return
        }
        /*
         * Resolve the anchor now: a press event's currentTarget is cleared
         * once its handlers return, before the body mounts and presents.
         */
        setInitialOpen({
          options: {
            index: options?.index,
            sourceViewTag: getDialogSourceViewTag({
              popover: nativeOptions?.popover,
              nativeSourceViewTag: nativeOptions?.sourceViewTag,
              options,
            }),
          },
        })
      },
      close: cb => {
        if (body.current) {
          body.current.close(cb)
        } else {
          // Cancels an open that hasn't mounted the body yet
          setInitialOpen(undefined)
        }
      },
    }),
    [nativeOptions?.popover, nativeOptions?.sourceViewTag],
  )
  useQueuedOpen(control)

  if (!initialOpen) return null
  return (
    <OuterBody
      {...props}
      handleRef={body}
      initialOpenOptions={initialOpen.options}
    />
  )
}

function OuterBody({
  children,
  control,
  onOpen,
  onClose,
  preventDismiss = false,
  nativeOptions,
  testID,
  handleRef,
  initialOpenOptions,
}: React.PropsWithChildren<DialogOuterProps> & {
  handleRef: React.Ref<DialogControlRefProps>
  initialOpenOptions: DialogControlOpenOptions
}) {
  const themeName = useThemeName()
  const t = useTheme(themeName)
  const ref = useRef<BottomSheetNativeComponent>(null)
  const closeCallbacks = useRef<(() => void)[]>([])
  const {setDialogIsOpen, setFullyExpandedCount} =
    useDialogStateControlContext()
  const safeAreaInsets = useSafeAreaInsets()

  const prevSnapPoint = useRef<BottomSheetSnapPoint>(
    BottomSheetSnapPoint.Hidden,
  )
  /** Whether this dialog is registered as open in the global dialog state. */
  const isRegisteredOpen = useRef(false)

  const [disableDrag, setDisableDrag] = useState(false)
  const [presentation, setPresentation] =
    useState<BottomSheetPresentationSizeChangeEvent['nativeEvent']>()
  const [sourceViewTag, setSourceViewTag] = useState<number>()
  const [snapPoint, setSnapPoint] = useState<BottomSheetSnapPoint>(
    BottomSheetSnapPoint.Partial,
  )
  const [contentScrollViewTag, setContentScrollViewTag] = useState<number>()
  /*
   * On iOS, `ScrollableInner` hands its ScrollView to the sheet, which then
   * measures the content's natural height from the ScrollView's content size.
   * That doesn't depend on the ScrollView's frame, so the content can be capped
   * at the presented height and the ScrollView scrolls when the content is
   * taller than the sheet (APP-3704). Full-height sheets are always at the
   * large detent, so they don't need it.
   */
  const measuredScrollViewTag =
    IS_IOS && !nativeOptions?.fullHeight ? contentScrollViewTag : undefined

  /*
   * Only user dismissal paths are blocked natively; the imperative `close`
   * below still dismisses the sheet.
   */
  const shouldPreventDismiss = preventDismiss || !!nativeOptions?.preventDismiss

  const callQueuedCallbacks = useCallback(() => {
    for (const cb of closeCallbacks.current) {
      try {
        cb()
      } catch (e: any) {
        logger.error(e || 'Error running close callback')
      }
    }

    closeCallbacks.current = []
  }, [])

  const open = useCallback<DialogControlProps['open']>(
    options => {
      // Run any leftover callbacks that might have been queued up before calling `.open()`
      callQueuedCallbacks()
      setSourceViewTag(
        getDialogSourceViewTag({
          popover: nativeOptions?.popover,
          nativeSourceViewTag: nativeOptions?.sourceViewTag,
          options,
        }),
      )
      /*
       * A full-height sheet only has the large detent, so it always opens at
       * Full. Set that before the content mounts rather than waiting for
       * onSnapPointChange: an autofocused input raises the keyboard mid-present,
       * and ScrollView ignores that keyboard notification if
       * automaticallyAdjustKeyboardInsets is still false, leaving the content
       * unscrollable until the keyboard reopens.
       */
      setSnapPoint(
        nativeOptions?.fullHeight
          ? BottomSheetSnapPoint.Full
          : BottomSheetSnapPoint.Partial,
      )
      onOpen?.()
      setDialogIsOpen(control.id, true)
      isRegisteredOpen.current = true
      ref.current?.present()
    },
    [
      setDialogIsOpen,
      control.id,
      callQueuedCallbacks,
      onOpen,
      nativeOptions?.popover,
      nativeOptions?.sourceViewTag,
      nativeOptions?.fullHeight,
    ],
  )

  // This is the function that we call when we want to dismiss the dialog.
  const close = useCallback<DialogControlProps['close']>(cb => {
    if (typeof cb === 'function') {
      closeCallbacks.current.push(cb)
    }
    ref.current?.dismiss()
  }, [])

  // This is the actual thing we are doing once we "confirm" the dialog. We want the dialog's close animation to
  // happen before we run this. It is passed to the `BottomSheet` component.
  const onCloseAnimationComplete = useCallback(() => {
    // This removes the dialog from our list of stored dialogs. Not super necessary on iOS, but on Android this
    // tells us that we need to toggle the accessibility overlay setting
    setDialogIsOpen(control.id, false)
    isRegisteredOpen.current = false
    callQueuedCallbacks()
    onClose?.()
  }, [callQueuedCallbacks, control.id, onClose, setDialogIsOpen])

  const onSnapPointChange = (e: BottomSheetSnapPointChangeEvent) => {
    const {snapPoint} = e.nativeEvent
    setSnapPoint(snapPoint)

    if (
      snapPoint === BottomSheetSnapPoint.Full &&
      prevSnapPoint.current !== BottomSheetSnapPoint.Full
    ) {
      setFullyExpandedCount(c => c + 1)
    } else if (
      snapPoint !== BottomSheetSnapPoint.Full &&
      prevSnapPoint.current === BottomSheetSnapPoint.Full
    ) {
      setFullyExpandedCount(c => c - 1)
    }
    prevSnapPoint.current = snapPoint
  }

  const onPresentationSizeChange = useCallback(
    (e: BottomSheetPresentationSizeChangeEvent) => {
      setPresentation(e.nativeEvent)
    },
    [setPresentation],
  )

  const onStateChange = (e: BottomSheetStateChangeEvent) => {
    if (e.nativeEvent.state === 'closed') {
      onCloseAnimationComplete()
      setPresentation(undefined)

      if (prevSnapPoint.current === BottomSheetSnapPoint.Full) {
        setFullyExpandedCount(c => c - 1)
      }
      prevSnapPoint.current = BottomSheetSnapPoint.Hidden
    }
  }

  useImperativeHandle(
    handleRef,
    () => ({
      open,
      close,
    }),
    [open, close],
  )

  const openInitially = useEffectEvent(() => open(initialOpenOptions))
  useLayoutEffect(() => openInitially(), [])

  /*
   * If this unmounts while the sheet is open, the native side dismisses the
   * orphaned sheet without sending a "closed" event, since the view is already
   * gone from React. Release the global dialog state that event would have
   * released.
   */
  const releaseOpenDialogState = useEffectEvent(() => {
    if (!isRegisteredOpen.current) return
    isRegisteredOpen.current = false
    setDialogIsOpen(control.id, false)
    if (prevSnapPoint.current === BottomSheetSnapPoint.Full) {
      setFullyExpandedCount(c => c - 1)
    }
  })
  useEffect(() => () => releaseOpenDialogState(), [])

  /*
   * Full-height and max-height sheets and popovers fill their presentation.
   * Content measured through its ScrollView is only capped at it (see
   * `BottomSheetNativeComponentInner`), and its ScrollView shrinks by default.
   */
  const isHeightConstrained =
    nativeOptions?.maxHeight != null ||
    nativeOptions?.fullHeight === true ||
    presentation?.isPopover === true
  const presentationMaxHeight =
    presentation?.height != null &&
    (presentation?.isPopover === true ||
      nativeOptions?.fullHeight === true ||
      nativeOptions?.maxHeight != null ||
      measuredScrollViewTag != null)
      ? Math.min(
          nativeOptions?.maxHeight ?? presentation.height,
          presentation.height,
        )
      : undefined

  const context = useMemo(
    () => ({
      close,
      isNativeDialog: true,
      availableWidth: presentation?.width,
      presentationBottomOffset: presentation?.bottomOffset ?? 0,
      isNativePopover: IS_IOS && presentation?.isPopover === true,
      nativeSnapPoint: snapPoint,
      disableDrag,
      preventDismiss: shouldPreventDismiss,
      setDisableDrag,
      isWithinDialog: true,
      isHeightConstrained,
      setContentScrollViewTag,
    }),
    [
      close,
      presentation,
      snapPoint,
      disableDrag,
      shouldPreventDismiss,
      setDisableDrag,
      isHeightConstrained,
      setContentScrollViewTag,
      presentation?.isPopover,
      nativeOptions?.popover,
    ],
  )

  return (
    <BottomSheet
      ref={ref}
      // device-bezel radius when undefined
      cornerRadius={IS_LIQUID_GLASS ? undefined : 20}
      backgroundColor={t.atoms.bg.backgroundColor}
      colorScheme={t.scheme}
      {...nativeOptions}
      preventDismiss={shouldPreventDismiss}
      sourceViewTag={sourceViewTag ?? nativeOptions?.sourceViewTag}
      onSnapPointChange={onSnapPointChange}
      onStateChange={onStateChange}
      onPresentationSizeChange={onPresentationSizeChange}
      contentScrollViewTag={measuredScrollViewTag}
      disableDrag={disableDrag}>
      <SafeAreaInsetsContext.Provider
        value={presentation?.safeAreaInsets ?? safeAreaInsets}>
        <Context.Provider value={context}>
          <BreakpointWidthContext.Provider value={presentation?.width}>
            {/*
             * On Android the sheet canvas is sized after the first layout, and
             * a `flex: 1` view keeps the height it measured then. Without
             * shrinking, a long ScrollableInner stays as tall as its content
             * and can't scroll. See BottomSheetNativeComponent.
             */}
            <SheetGestureRoot
              style={isHeightConstrained && [a.flex_1, a.flex_shrink]}>
              <View
                testID={testID}
                style={[
                  a.relative,
                  isHeightConstrained && [a.flex_1, android(a.flex_shrink)],
                  presentationMaxHeight != null && {
                    maxHeight: presentationMaxHeight,
                  },
                ]}>
                {children}
              </View>
            </SheetGestureRoot>
          </BreakpointWidthContext.Provider>
        </Context.Provider>
      </SafeAreaInsetsContext.Provider>
    </BottomSheet>
  )
}

/**
 * On Android the sheet is its own window with its own React root, outside the
 * app's `GestureHandlerRootView`, so gesture-handler gestures inside it (like
 * dragging to reorder) never activate without a root of their own.
 */
function SheetGestureRoot({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>
  children: React.ReactNode
}) {
  if (!IS_ANDROID) return children
  return (
    <GestureHandlerRootView style={style}>{children}</GestureHandlerRootView>
  )
}

/**
 * @deprecated use `Dialog.ScrollableInner` instead
 */
export function Inner(props: DialogInnerProps) {
  return <ScrollableInner {...props} />
}

export function ScrollableInner({
  ref,
  children,
  contentContainerStyle,
  contentInsetAdjustmentBehavior,
  header,
  footer,
  style,
  ...props
}: DialogInnerProps & {
  ref?: React.Ref<React.ComponentRef<typeof ScrollView>>
}) {
  const {
    nativeSnapPoint,
    disableDrag,
    setDisableDrag,
    isHeightConstrained,
    isNativePopover,
    setContentScrollViewTag,
  } = useDialogContext()
  const isAtMaxSnapPoint =
    nativeSnapPoint === BottomSheetSnapPoint.Full || isNativePopover
  const insets = useSafeAreaInsets()
  const [keyboardHeight, setKeyboardHeight] = useState(() =>
    IS_ANDROID ? (Keyboard.metrics()?.height ?? 0) : 0,
  )

  const keyboardEventHandler = useCallback((e: KeyboardEvent) => {
    setKeyboardHeight(e.endCoordinates.height)
  }, [])
  useOnKeyboard('keyboardDidShow', keyboardEventHandler)
  useOnKeyboard('keyboardDidHide', keyboardEventHandler)

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!IS_ANDROID) {
      return
    }
    const {contentOffset} = e.nativeEvent
    if (contentOffset.y > 0 && !disableDrag) {
      setDisableDrag(true)
    } else if (contentOffset.y <= 1 && disableDrag) {
      setDisableDrag(false)
    }
  }

  return (
    <>
      <ScrollView
        style={[isHeightConstrained && a.flex_1, style]}
        contentContainerStyle={[
          a.pt_2xl,
          IS_LIQUID_GLASS ? a.px_2xl : a.px_xl,
          platform({
            ios:
              contentInsetAdjustmentBehavior === 'never'
                ? {paddingBottom: tokens.space._2xl + insets.bottom}
                : a.pb_2xl,
            android: {
              paddingBottom: keyboardHeight + insets.bottom + tokens.space.xl,
            },
          }),
          contentContainerStyle,
        ]}
        ref={mergeRefs([
          ref,
          (node: React.ComponentRef<typeof ScrollView> | null) => {
            setContentScrollViewTag(getNativeViewTag(node))
            return () => setContentScrollViewTag(undefined)
          },
        ])}
        showsVerticalScrollIndicator={IS_ANDROID ? false : undefined}
        contentInsetAdjustmentBehavior={
          contentInsetAdjustmentBehavior ??
          (isAtMaxSnapPoint ? 'automatic' : 'never')
        }
        automaticallyAdjustKeyboardInsets={isAtMaxSnapPoint}
        {...props}
        bounces={isAtMaxSnapPoint}
        scrollEventThrottle={50}
        // set drag state based on scroll on android.
        // we want to detect if it's at the top or not, so watch
        // scrollEndDrag and momentumScrollEnd as well
        onScroll={android(onScroll)}
        onScrollEndDrag={android(onScroll)}
        onMomentumScrollEnd={android(onScroll)}
        keyboardShouldPersistTaps="handled"
        // TODO: figure out why this positions the header absolutely (rather than stickily)
        // on Android. fine to disable for now, because we don't have any
        // dialogs that use this that actually scroll -sfn
        stickyHeaderIndices={ios(header ? [0] : undefined)}>
        {header}
        {children}
      </ScrollView>
      {footer}
    </>
  )
}

export const InnerFlatList = forwardRef<
  ListMethods,
  ListProps<any> & {
    webInnerStyle?: StyleProp<ViewStyle>
    webInnerContentContainerStyle?: StyleProp<ViewStyle>
    footer?: React.ReactNode
  }
>(function InnerFlatList(
  {headerOffset, footer, style, contentContainerStyle, ...props},
  ref,
) {
  const insets = useSafeAreaInsets()
  const {nativeSnapPoint, disableDrag, setDisableDrag, isNativePopover} =
    useDialogContext()

  const isAtMaxSnapPoint =
    nativeSnapPoint === BottomSheetSnapPoint.Full || isNativePopover

  const onScroll = (e: ScrollEvent) => {
    'worklet'
    if (!IS_ANDROID) {
      return
    }
    const {contentOffset} = e
    if (contentOffset.y > 0 && !disableDrag) {
      scheduleOnRN(setDisableDrag, true)
    } else if (contentOffset.y <= 1 && disableDrag) {
      scheduleOnRN(setDisableDrag, false)
    }
  }

  return (
    <ScrollProvider
      onScroll={onScroll}
      onEndDrag={onScroll}
      onMomentumEnd={onScroll}>
      <List
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior={
          isAtMaxSnapPoint ? 'automatic' : 'never'
        }
        automaticallyAdjustKeyboardInsets={isAtMaxSnapPoint}
        scrollIndicatorInsets={{top: headerOffset}}
        bounces={isAtMaxSnapPoint}
        ref={ref}
        showsVerticalScrollIndicator={IS_ANDROID ? false : undefined}
        {...props}
        style={[a.h_full, style]}
        contentContainerStyle={[
          {paddingTop: headerOffset},
          android({
            paddingBottom: insets.top + insets.bottom + tokens.space.xl,
          }),
          contentContainerStyle,
        ]}
      />
      {footer}
    </ScrollProvider>
  )
})

export function FlatListFooter({
  children,
  onLayout,
  border = true,
}: {
  children: React.ReactNode
  onLayout?: (event: LayoutChangeEvent) => void
  border?: boolean
}) {
  const t = useTheme()
  const {bottom} = useSafeAreaInsets()
  const {presentationBottomOffset} = useDialogContext()
  const {height} = useReanimatedKeyboardAnimation()

  const animatedStyle = useAnimatedStyle(() => {
    if (!IS_IOS) return {}
    return {
      transform: [
        {
          translateY: Math.min(
            0,
            height.get() + bottom + presentationBottomOffset - 10,
          ),
        },
      ],
    }
  })

  return (
    <Animated.View
      onLayout={onLayout}
      style={[
        a.absolute,
        a.bottom_0,
        a.w_full,
        a.z_10,
        border && a.border_t,
        t.atoms.bg,
        t.atoms.border_contrast_low,
        a.px_lg,
        a.pt_md,
        {paddingBottom: bottom + tokens.space.md},
        // TODO: had to admit defeat here, but we should
        // try and get this to work for Android as well -sfn
        ios(animatedStyle),
      ]}>
      {children}
    </Animated.View>
  )
}

export function Handle({
  difference = false,
  fill,
}: {
  difference?: boolean
  fill?: string
}) {
  const t = useTheme()
  const {_} = useLingui()
  const {screenReaderEnabled} = useA11y()
  const {close, isNativePopover} = useDialogContext()

  return (
    <View style={[a.absolute, a.w_full, a.align_center, a.z_10, {height: 20}]}>
      <Pressable
        accessible={screenReaderEnabled}
        onPress={() => close()}
        accessibilityLabel={_(msg`Dismiss`)}
        accessibilityHint={_(msg`Double tap to close the dialog`)}>
        {!isNativePopover && (
          <View
            style={[
              a.rounded_sm,
              {
                top: tokens.space._2xl / 2 - 2.5,
                width: 35,
                height: 5,
                alignSelf: 'center',
              },
              difference
                ? {
                    // TODO: mixBlendMode is only available on the new architecture -sfn
                    // backgroundColor: t.palette.white,
                    // mixBlendMode: 'difference',
                    backgroundColor: t.palette.white,
                    opacity: 0.75,
                  }
                : {
                    backgroundColor: fill || t.palette.contrast_975,
                    opacity: 0.5,
                  },
            ]}
          />
        )}
      </Pressable>
    </View>
  )
}

export function Close() {
  return null
}

export function Backdrop() {
  return null
}
