import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {Nux, useNux, useSaveNux} from '#/state/queries/nuxs'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon} from '#/components/Button'
import {Sparkle_Stroke2_Corner0_Rounded_Filled as SparkleIcon} from '#/components/icons/Sparkle'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import {Text} from '#/components/Typography'

/*
 * Centers the icon and the 25px dismiss button on the text's first line
 * (text_sm at leading_snug is about 18px tall).
 */
const ICON_OFFSET = 1
const BUTTON_OFFSET = -3

/** Explains where the feed's activity comes from, until dismissed. */
export function FeedHint() {
  const t = useTheme()
  const {t: l} = useLingui()
  const {nux, status} = useNux(Nux.AtmosphereActivityFeedHint)
  const {mutate: saveNux, variables: saving} = useSaveNux()

  // Hidden as soon as it's dismissed, before the save lands.
  if (status !== 'ready' || nux?.completed || saving) return null

  return (
    <View
      testID="activityFeedHint"
      style={[a.flex_row, a.align_start, a.gap_sm, a.pl_lg, a.pr_sm, a.pt_lg]}>
      <View style={{marginTop: ICON_OFFSET}}>
        <SparkleIcon size="sm" fill={t.palette.primary_500} />
      </View>
      <Text
        style={[
          a.flex_1,
          a.text_sm,
          a.leading_snug,
          t.atoms.text_contrast_medium,
        ]}>
        <Trans>
          This feed is built from who you follow. Follow more to see their
          content here.
        </Trans>
      </Text>
      <Button
        testID="activityFeedHintDismiss"
        label={l`Dismiss`}
        color="secondary"
        size="tiny"
        shape="round"
        style={[a.bg_transparent, {marginTop: BUTTON_OFFSET}]}
        onPress={() =>
          saveNux({
            id: Nux.AtmosphereActivityFeedHint,
            completed: true,
            data: undefined,
          })
        }>
        <ButtonIcon icon={XIcon} />
      </Button>
    </View>
  )
}
