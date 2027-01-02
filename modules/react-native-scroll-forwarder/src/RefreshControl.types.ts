import {type RefreshControlProps as RNRefreshControlProps} from 'react-native'

export type RefreshControlProps = RNRefreshControlProps & {
  /** Only needed on iOS, as Android doesn't play one. */
  disableHaptics?: boolean
}
