import {forwardRef, useCallback, useEffect, useState} from 'react'
import {
  AccessibilityInfo,
  Image as RNImage,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native'
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import Svg, {Path, type SvgProps} from 'react-native-svg'
import {scheduleOnRN} from 'react-native-worklets'
import {Image} from 'expo-image'
import * as SplashScreen from 'expo-splash-screen'

import {Logotype} from '#/view/icons/Logotype'
import {atoms as a, useBreakpoints} from '#/alf'
// @ts-expect-error
import splashImagePointer from '../assets/splash/splash.png'
// @ts-expect-error
import darkSplashImagePointer from '../assets/splash/splash-dark.png'

const splashImageUri = RNImage.resolveAssetSource(splashImagePointer)!.uri
const darkSplashImageUri = RNImage.resolveAssetSource(
  darkSplashImagePointer,
)!.uri

const INTRO_MS = 150
const ZOOM_MS = 350
const FADE_MS = 200

/**
 * Smallest logo scale at which the butterfly covers a screen of this size.
 * At scale 1 the logo is 100pt wide, so one unit of its 64-wide viewBox is
 * 1.5625pt. From the logo's centre at (32, 33), the gap between the top wings
 * is 6.7 units up, the gap between the bottom wings 9 units down, and the
 * notches between upper and lower wings 11 units to each side.
 */
function getCoverScale(width: number, height: number, insetTop: number) {
  const unit = 100 / 64
  const centerY = height / 2 - insetTop / 2
  return (
    Math.max(
      centerY / (6.7 * unit),
      (height - centerY) / (9 * unit),
      width / 2 / (11 * unit),
    ) * 1.1
  )
}

export const Logo = forwardRef(function LogoImpl(props: SvgProps, ref) {
  const width = 1000
  const height = width * (67 / 64)
  return (
    <Svg
      fill="none"
      // @ts-expect-error it's fiiiiine
      ref={ref}
      viewBox="0 0 64 66"
      style={[{width, height}, props.style]}>
      <Path
        fill={props.fill || '#fff'}
        d="M13.873 3.77C21.21 9.243 29.103 20.342 32 26.3v15.732c0-.335-.13.043-.41.858-1.512 4.414-7.418 21.642-20.923 7.87-7.111-7.252-3.819-14.503 9.125-16.692-7.405 1.252-15.73-.817-18.014-8.93C1.12 22.804 0 8.431 0 6.488 0-3.237 8.579-.18 13.873 3.77ZM50.127 3.77C42.79 9.243 34.897 20.342 32 26.3v15.732c0-.335.13.043.41.858 1.512 4.414 7.418 21.642 20.923 7.87 7.111-7.252 3.819-14.503-9.125-16.692 7.405 1.252 15.73-.817 18.014-8.93C62.88 22.804 64 8.431 64 6.488 64-3.237 55.422-.18 50.127 3.77Z"
      />
    </Svg>
  )
})

type Props = {
  isReady: boolean
}

export function Splash(props: React.PropsWithChildren<Props>) {
  'use no memo'
  const insets = useSafeAreaInsets()
  const {width, height} = useWindowDimensions()
  const coverScale = getCoverScale(width, height, insets.top)
  const {gtMobile} = useBreakpoints()
  const intro = useSharedValue(0)
  const outroLogo = useSharedValue(0)
  const outroApp = useSharedValue(0)
  const outroFade = useSharedValue(0)
  const [isAnimationComplete, setIsAnimationComplete] = useState(false)
  const [isImageLoaded, setIsImageLoaded] = useState(false)
  const [isLayoutReady, setIsLayoutReady] = useState(false)
  const [reduceMotion, setReduceMotion] = useState<boolean | undefined>(false)
  const isReady =
    props.isReady &&
    isImageLoaded &&
    isLayoutReady &&
    reduceMotion !== undefined

  const colorScheme = useColorScheme()
  const isDarkMode = colorScheme === 'dark'

  const logoAnimation = useAnimatedStyle(() => {
    /*
     * Zoom in log space so the logo grows at a steady perceived rate - a
     * linear scale to a large value covers the screen in the first couple of
     * frames and then spends the rest invisibly huge. The zoom ends just as
     * the logo covers the screen, and it keeps growing while it fades.
     */
    const outroScale =
      reduceMotion === true
        ? 1
        : Math.pow(coverScale, Math.min(outroLogo.get(), 1)) *
          (1 + 2 * outroFade.get())

    const introOpacity = interpolate(intro.get(), [0, 1], [0, 1], 'clamp')
    const outroOpacity = 1 - outroFade.get()

    return {
      opacity: introOpacity * outroOpacity,
      transform: [{translateY: -(insets.top / 2)}, {scale: 0.1 * outroScale}],
    }
  })
  const bottomLogoAnimation = useAnimatedStyle(() => {
    return {
      opacity: interpolate(intro.get(), [0, 1], [0, 1], 'clamp'),
    }
  })

  /*
   * Once the logo covers the screen, drop the splash and fade only the logo.
   * Fading both together lets the blue show through the white logo.
   */
  const splashAnimation = useAnimatedStyle(() => {
    if (reduceMotion === true) {
      return {opacity: 1 - outroFade.get()}
    }
    return {opacity: outroLogo.get() >= 1 ? 0 : 1}
  })

  /**
   * Keep the app opaque so iOS blur/glass effects can initialize while the
   * splash hides it. No scale on tablet layouts, where it leaves the top of
   * the sidebar blurred by its scroll edge effect after launch.
   */
  const appAnimation = useAnimatedStyle(() => {
    return {
      transform: [
        {
          scale: gtMobile
            ? 1
            : interpolate(outroApp.get(), [0, 1], [1.1, 1], 'clamp'),
        },
      ],
    }
  })

  const onFinish = useCallback(() => setIsAnimationComplete(true), [])
  const onLayout = useCallback(() => setIsLayoutReady(true), [])
  const onLoadEnd = useCallback(() => setIsImageLoaded(true), [])

  useEffect(() => {
    if (isReady) {
      SplashScreen.hideAsync()
        .then(() => {
          /*
           * The logo fades in while it starts to grow, so the whole thing
           * reads as one motion. The ease-in keeps it small while it fades.
           */
          intro.set(
            withTiming(1, {
              duration: INTRO_MS,
              easing: Easing.out(Easing.cubic),
            }),
          )
          outroLogo.set(
            withTiming(
              1,
              {duration: ZOOM_MS, easing: Easing.in(Easing.quad)},
              () => {
                'worklet'
                // Chained so the fade can't start before the logo covers the
                // screen and the splash is dropped.
                outroFade.set(
                  withTiming(
                    1,
                    {duration: FADE_MS, easing: Easing.out(Easing.quad)},
                    () => {
                      scheduleOnRN(onFinish)
                    },
                  ),
                )
              },
            ),
          )
          outroApp.set(
            withTiming(1, {
              duration: ZOOM_MS + FADE_MS,
              easing: Easing.out(Easing.cubic),
            }),
          )
        })
        .catch(() => {})
    }
  }, [onFinish, intro, outroLogo, outroApp, outroFade, isReady])

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion)
  }, [])

  // special off-spec color for dark mode
  const logoBg = isDarkMode ? '#0F1824' : '#fff'

  return (
    <View style={{flex: 1}} onLayout={onLayout}>
      {isReady && (
        <Animated.View style={[{flex: 1}, appAnimation]}>
          {props.children}
        </Animated.View>
      )}

      {!isAnimationComplete && (
        <Animated.View
          style={[
            a.absolute,
            a.inset_0,
            // The splash PNGs contain partially transparent pixels.
            {backgroundColor: isDarkMode ? '#002861' : '#006AFF'},
            splashAnimation,
          ]}>
          <Image
            accessibilityIgnoresInvertColors
            onLoadEnd={onLoadEnd}
            source={{uri: isDarkMode ? darkSplashImageUri : splashImageUri}}
            style={[a.absolute, a.inset_0]}
          />

          <Animated.View
            style={[
              bottomLogoAnimation,
              {
                position: 'absolute',
                bottom: insets.bottom + 40,
                left: 0,
                right: 0,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: 0,
              },
            ]}>
            <Logotype fill="#fff" width={90} />
          </Animated.View>
        </Animated.View>
      )}

      {isReady && !isAnimationComplete && (
        <Animated.View
          style={[
            a.absolute,
            a.inset_0,
            logoAnimation,
            {
              flex: 1,
              justifyContent: 'center',
              alignItems: 'center',
            },
          ]}>
          <Logo fill={logoBg} />
        </Animated.View>
      )}
    </View>
  )
}
