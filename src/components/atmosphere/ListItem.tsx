import {View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {Text} from '#/components/Typography'

/** The height of a list item's image, and its width when square. */
export const LIST_ITEM_IMAGE_SIZE = 48

/**
 * A one-line summary of a card, for lists of them: a thumbnail, a title, a
 * line of details, and an action. Like the cards, the parts link separately.
 */
export function ListItemLayout({
  testID,
  thumbnail,
  title,
  details,
  action,
}: {
  testID: string
  thumbnail: React.ReactNode
  title: React.ReactNode
  details?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <View testID={testID} style={[a.flex_row, a.align_center, a.gap_md]}>
      <View style={a.flex_shrink_0}>{thumbnail}</View>
      <View style={[a.flex_1, a.gap_2xs]}>
        {title}
        {details}
      </View>
      {action ? <View style={a.flex_shrink_0}>{action}</View> : undefined}
    </View>
  )
}

/** The style for details, and any links in them. */
export function useListItemDetailsStyle() {
  const t = useTheme()
  return [a.text_xs, a.leading_snug, t.atoms.text_contrast_medium]
}

/**
 * Details on one line, joined with dots, e.g. "@alice.com · 6 photos". Give
 * each element part a `key`; falsy parts are left out.
 */
export function ListItemDetails({partsText}: {partsText: React.ReactNode[]}) {
  const style = useListItemDetailsStyle()
  const shown = partsText.filter(Boolean)
  if (!shown.length) return null

  return (
    <Text emoji numberOfLines={1} style={style}>
      {shown.flatMap((part, index) => (index > 0 ? [' · ', part] : [part]))}
    </Text>
  )
}
