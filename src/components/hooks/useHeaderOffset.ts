import {useWindowDimensions} from 'react-native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'

import {useBreakpoints} from '#/alf'
import {useHeaderInsets} from '#/components/hooks/useHeaderInsets'
import {IS_NATIVE, IS_WEB} from '#/env'

export function useHeaderOffset() {
  const {gtMobile} = useBreakpoints()
  const {fontScale} = useWindowDimensions()
  const {top} = useSafeAreaInsets()
  const insets = useHeaderInsets()
  if (gtMobile && IS_WEB) {
    return 0
  }
  const navBarHeight = insets.right
    ? Math.max(52, top)
    : 48 + (IS_NATIVE ? insets.top : 0)
  const tabBarPad = 10 + 10 + 3 // padding + border
  const normalLineHeight = 20 // matches tab bar
  const tabBarText = normalLineHeight * fontScale
  return navBarHeight + tabBarPad + tabBarText
}
