import {requireNativeViewManager} from 'expo-modules-core'

import {type SplashMaskViewProps} from './types'

const NativeView: React.ComponentType<SplashMaskViewProps> =
  requireNativeViewManager('ExpoBlueskySplashMask')

export default function SplashMaskView(props: SplashMaskViewProps) {
  return <NativeView {...props} />
}
