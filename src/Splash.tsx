import {Fragment, useCallback, useEffect, useState} from 'react'
import {
  AccessibilityInfo,
  Image as RNImage,
  useColorScheme,
  View,
} from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {scheduleOnRN} from 'react-native-worklets'
import {NavigationBar} from 'expo-navigation-bar'
import * as SplashScreen from 'expo-splash-screen'
import {StatusBar} from 'expo-status-bar'
import {SplashMaskView} from '@bsky.app/expo-bluesky-swiss-army'

import {Logotype} from '#/view/icons/Logotype'
import {atoms as a, useBreakpoints} from '#/alf'
import {IS_ANDROID, IS_IOS} from '#/env'
// @ts-expect-error
import splashImagePointer from '../assets/splash/splash.png'
// @ts-expect-error
import darkSplashImagePointer from '../assets/splash/splash-dark.png'

const splashImageUri = RNImage.resolveAssetSource(splashImagePointer)!.uri
const darkSplashImageUri = RNImage.resolveAssetSource(
  darkSplashImagePointer,
)!.uri

/**
 * The Android system splash already shows the butterfly, so there's nothing to
 * bring in.
 */
const INTRO_MS = IS_ANDROID ? 0 : 200
const CONTRACT_MS = 450
const CONTRACT_SCALE = 0.85
const ZOOM_MS = 300
const ZOOM_EXPONENT = 2.5
const REDUCED_MOTION_FADE_MS = 300
/**
 * Android only. Our splash matches the system one, so this fade only shows when
 * Android launched us without the icon, or drew it slightly differently.
 */
const SYSTEM_SPLASH_FADE_MS = 100
/**
 * Unmounts the splash if the native animation never reports back.
 */
const FALLBACK_MS = 3000

if (IS_ANDROID) {
  SplashScreen.setOptions({duration: SYSTEM_SPLASH_FADE_MS})
}

type Props = {
  isReady: boolean
}

/**
 * The splash sits on top of the app with a butterfly-shaped hole cut out of it
 * (see `SplashMaskView`). The hole first shows a plain fill, so the
 * butterfly looks solid; as the hole grows to uncover the screen the fill
 * fades out to reveal the app inside the butterfly.
 */
export function Splash(props: React.PropsWithChildren<Props>) {
  'use no memo'
  const insets = useSafeAreaInsets()
  const {gtMobile} = useBreakpoints()
  const outroApp = useSharedValue(0)
  const outroLogotype = useSharedValue(0)
  const reducedMotionFade = useSharedValue(0)
  const [isAnimationComplete, setIsAnimationComplete] = useState(false)
  const [isImageLoaded, setIsImageLoaded] = useState(IS_ANDROID)
  const [isLayoutReady, setIsLayoutReady] = useState(false)
  const [reduceMotion, setReduceMotion] = useState<boolean | undefined>(
    undefined,
  )
  const [isNativeSplashHidden, setIsNativeSplashHidden] = useState(false)
  const isReady =
    props.isReady && isNativeSplashHidden && reduceMotion !== undefined

  const colorScheme = useColorScheme()
  const isDarkMode = colorScheme === 'dark'
  const logotypeBottom = insets.bottom + 40

  const logotypeAnimation = useAnimatedStyle(() => ({
    opacity: 1 - outroLogotype.get(),
  }))
  const splashAnimation = useAnimatedStyle(() => ({
    opacity: 1 - reducedMotionFade.get(),
  }))

  /**
   * Keep the app opaque so iOS blur/glass effects can initialize while the
   * splash hides it. No scale on tablet layouts, where it leaves the top of
   * the sidebar blurred by its scroll edge effect after launch.
   */
  const appAnimation = useAnimatedStyle(() => ({
    transform: [
      {
        scale: gtMobile || reduceMotion ? 1 : 1.1 - 0.1 * outroApp.get(),
      },
    ],
  }))

  const onFinish = useCallback(() => setIsAnimationComplete(true), [])
  const onLayout = useCallback(() => setIsLayoutReady(true), [])
  const onImageLoad = useCallback(() => setIsImageLoaded(true), [])

  /*
   * The native view runs the timeline, and it starts in the same commit that
   * mounts the app. Line up with it when it reports in rather than starting
   * our own timers, which can be hundreds of ms early while JS is busy.
   */
  const onAnimationStart = () => {
    const zoomStart = INTRO_MS + CONTRACT_MS
    outroApp.set(
      withDelay(
        zoomStart,
        withTiming(1, {duration: ZOOM_MS, easing: Easing.out(Easing.cubic)}),
      ),
    )
    outroLogotype.set(
      withDelay(zoomStart, withTiming(1, {duration: ZOOM_MS / 2})),
    )
  }

  /*
   * Our splash looks the same as the native one, so swap them as soon as we
   * can. The animation begins as the app mounts, so hiding the native splash
   * any later would cover the start of it.
   */
  useEffect(() => {
    if (!isImageLoaded || !isLayoutReady) return
    const onHidden = () => setIsNativeSplashHidden(true)
    SplashScreen.hideAsync().then(onHidden, onHidden)
  }, [isImageLoaded, isLayoutReady])

  useEffect(() => {
    if (!isReady) return
    if (reduceMotion) {
      reducedMotionFade.set(
        withTiming(
          1,
          {
            duration: REDUCED_MOTION_FADE_MS,
            // This branch only runs with Reduce Motion on, which would otherwise skip the fade.
            reduceMotion: ReduceMotion.Never,
          },
          () => {
            'worklet'
            scheduleOnRN(onFinish)
          },
        ),
      )
    }
    const timeout = setTimeout(() => {
      outroApp.set(1)
      onFinish()
    }, FALLBACK_MS)
    return () => clearTimeout(timeout)
  }, [isReady, reduceMotion, onFinish, outroApp, reducedMotionFade])

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduceMotion)
      .catch(() => setReduceMotion(false))
  }, [])

  return (
    <View style={{flex: 1}} onLayout={onLayout}>
      {isReady && (
        <Animated.View style={[{flex: 1}, appAnimation]}>
          {props.children}
        </Animated.View>
      )}

      {!isAnimationComplete && (
        <Animated.View style={[a.absolute, a.inset_0, splashAnimation]}>
          <SplashMaskView
            source={isDarkMode ? darkSplashImageUri : splashImageUri}
            // The splash PNGs contain partially transparent pixels.
            backdropColor={isDarkMode ? '#002861' : '#006AFF'}
            // special off-spec color for dark mode
            fillColor={isDarkMode && !IS_ANDROID ? '#0F1824' : '#fff'}
            logoOffsetY={-(insets.top / 2)}
            introDuration={INTRO_MS}
            contractDuration={CONTRACT_MS}
            contractScale={CONTRACT_SCALE}
            zoomDuration={ZOOM_MS}
            zoomExponent={ZOOM_EXPONENT}
            logotypeBottom={logotypeBottom}
            playing={isReady && reduceMotion === false}
            onImageLoad={onImageLoad}
            onAnimationStart={onAnimationStart}
            onAnimationEnd={onFinish}
            style={[a.absolute, a.inset_0]}
          />

          {IS_IOS && (
            <Animated.View
              style={[
                logotypeAnimation,
                {
                  position: 'absolute',
                  bottom: logotypeBottom,
                  left: 0,
                  right: 0,
                  alignItems: 'center',
                  justifyContent: 'center',
                },
              ]}>
              <Logotype fill="#fff" width={90} />
            </Animated.View>
          )}
        </Animated.View>
      )}

      {IS_ANDROID && !isAnimationComplete && (
        // The last bar to mount wins, so mount these again after the app's.
        <Fragment key={isReady ? 'app' : 'splash'}>
          <StatusBar animated style="light" />
          <NavigationBar style="light" />
        </Fragment>
      )}
    </View>
  )
}
