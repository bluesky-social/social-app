import {processColor} from 'react-native'
import {requireNativeViewManager} from 'expo-modules-core'

import {type SplashMaskViewProps} from './types'

const NativeView: React.ComponentType<
  Omit<
    SplashMaskViewProps,
    | 'source'
    | 'logoOffsetY'
    | 'introDuration'
    | 'onImageLoad'
    | 'backdropColor'
    | 'fillColor'
  > & {
    backdropColor: ReturnType<typeof processColor>
    fillColor: ReturnType<typeof processColor>
  }
> = requireNativeViewManager('ExpoBlueskySplashMask')

/**
 * Expo's own colour conversion needs API 26.
 */
export default function SplashMaskView({
  backdropColor,
  fillColor,
  source: _source,
  logoOffsetY: _logoOffsetY,
  introDuration: _introDuration,
  onImageLoad: _onImageLoad,
  ...props
}: SplashMaskViewProps) {
  return (
    <NativeView
      {...props}
      backdropColor={processColor(backdropColor)}
      fillColor={processColor(fillColor)}
    />
  )
}
