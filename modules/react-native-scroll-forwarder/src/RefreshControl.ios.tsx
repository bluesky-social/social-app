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
}: RefreshControlProps) {
  const [refreshEventCount, setRefreshEventCount] = useState(0)

  return (
    <NativeRefreshControl
      testID={testID}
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
