import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {Text} from '#/components/Typography'

/** A titled section of the apps listing, with an optional "See all". */
export function AppListHeader({
  title,
  onPressSeeAll,
}: {
  title: string
  /** Shows "See all" when set. */
  onPressSeeAll?: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()

  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.justify_between,
        a.gap_md,
        a.px_lg,
      ]}>
      <Text
        role="heading"
        aria-level={2}
        numberOfLines={1}
        style={[
          a.flex_1,
          a.text_xl,
          a.font_bold,
          a.leading_snug,
          t.atoms.text,
        ]}>
        {title}
      </Text>
      {onPressSeeAll ? (
        <Button
          label={l`See all ${title}`}
          onPress={onPressSeeAll}
          color="primary"
          variant="ghost"
          size="small">
          <ButtonText>{l`See all`}</ButtonText>
        </Button>
      ) : undefined}
    </View>
  )
}
