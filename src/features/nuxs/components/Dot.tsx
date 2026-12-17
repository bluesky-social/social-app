import {View, type ViewStyle} from 'react-native'

import {atoms as a, useTheme} from '#/alf'

/**
 * The little blue dot used to nudge a user towards a certain feature. Use
 * `inline` to place it in the surrounding layout. By default it is absolutely
 * positioned via the `top`, `bottom`, `left`, and `right` props.
 */
export function Dot({
  top,
  bottom,
  left,
  right,
  inline = false,
}: Pick<ViewStyle, 'top' | 'bottom' | 'left' | 'right'> & {inline?: boolean}) {
  const t = useTheme()
  return (
    <View style={!inline && [a.absolute, {top, bottom, left, right}]}>
      <View
        style={[
          a.rounded_full,
          {
            height: 8,
            width: 8,
            backgroundColor: t.palette.primary_500,
          },
        ]}
      />
    </View>
  )
}
