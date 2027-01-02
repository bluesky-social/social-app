import {RefreshControl as RNRefreshControl} from 'react-native'

import {type RefreshControlProps} from './RefreshControl.types'

export function RefreshControl({
  disableHaptics: _,
  ...rest
}: RefreshControlProps) {
  return <RNRefreshControl {...rest} />
}
