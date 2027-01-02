import {
  codegenNativeComponent,
  type CodegenTypes,
  type ColorValue,
  type ViewProps,
} from 'react-native'

export interface NativeProps extends ViewProps {
  refreshing: boolean
  /** Increments with every `onRefresh`, so native knows JS has handled it. */
  refreshEventCount: CodegenTypes.Int32
  onRefresh?: CodegenTypes.DirectEventHandler<null>
  progressViewOffset?: CodegenTypes.WithDefault<CodegenTypes.Float, 0>
  tintColor?: ColorValue
  disableHaptics?: boolean
}

export default codegenNativeComponent<NativeProps>('BskyRefreshControl', {
  excludedPlatforms: ['android'],
})
