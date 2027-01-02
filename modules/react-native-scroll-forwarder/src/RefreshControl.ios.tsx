import {useState} from 'react'

import {default as NativeRefreshControl} from './BskyRefreshControlNativeComponent'
import {type RefreshControlProps} from './RefreshControl.types'

export function RefreshControl({
  refreshing,
  onRefresh,
  progressViewOffset,
  tintColor,
  disableHaptics,
  testID,
  accessibilityLabel,
}: RefreshControlProps) {
  const [refreshEventCount, setRefreshEventCount] = useState(0)

  return (
    // oxlint-disable-next-line react-native-a11y/has-accessibility-hint -- only ever announced
    <NativeRefreshControl
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      refreshing={refreshing}
      refreshEventCount={refreshEventCount}
      onRefresh={() => {
        setRefreshEventCount(count => count + 1)
        void onRefresh?.()
      }}
      progressViewOffset={progressViewOffset}
      tintColor={tintColor}
      disableHaptics={disableHaptics}
    />
  )
}
