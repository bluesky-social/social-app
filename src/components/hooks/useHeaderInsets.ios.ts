import {useReservedRegions} from 'react-native-reserved-regions'
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context'

/** Share the status bar row only when the obstruction is in the top right. */
export function useHeaderInsets() {
  const {top} = useSafeAreaInsets()
  const {width} = useSafeAreaFrame()
  const occlusions = useReservedRegions().filter(
    ({kind, frame}) =>
      kind === 'occlusion' &&
      frame.y < top &&
      frame.y + frame.height > 0 &&
      frame.x + frame.width > 0,
  )
  const left = Math.min(width, ...occlusions.map(({frame}) => frame.x))

  return left > width / 2 && left < width
    ? {top: 0, right: width - left}
    : {top, right: 0}
}
