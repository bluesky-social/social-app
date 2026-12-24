import {useSafeAreaInsets} from 'react-native-safe-area-context'

export function useHeaderInsets() {
  const {top} = useSafeAreaInsets()
  return {top, right: 0}
}
