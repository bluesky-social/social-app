import {View} from 'react-native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, tokens, useTheme, utils} from '#/alf'
import {TimesLarge_Stroke2_Corner0_Rounded as CloseIcon} from '#/components/icons/TimesLarge'
import {CircleChromeButton} from '#/components/Lightbox/chrome/CircleChromeButton'
import {Text} from '#/components/Typography'

/**
 * A progress segment per photo, filled up to the current one, then the close
 * button and the photo count. A single photo gets only the close button.
 */
export function TopChrome({
  total,
  photoIndex,
  onClose,
}: {
  total: number
  photoIndex: number
  onClose: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const hasPaging = total > 1
  const position = photoIndex + 1

  return (
    <View
      pointerEvents="box-none"
      style={[
        a.absolute,
        a.top_0,
        a.left_0,
        a.right_0,
        a.gap_md,
        {
          paddingTop: insets.top + tokens.space.sm,
          paddingLeft: insets.left + tokens.space.md,
          paddingRight: insets.right + tokens.space.md,
        },
      ]}>
      {hasPaging && (
        <View
          testID="galleryViewerProgress"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[a.flex_row, a.gap_xs]}>
          {Array.from({length: total}, (_, index) => (
            <View
              key={index}
              style={[
                a.flex_1,
                a.rounded_full,
                {
                  height: 2,
                  backgroundColor:
                    index <= photoIndex
                      ? t.palette.white
                      : utils.alpha(t.palette.white, 0.3),
                },
              ]}
            />
          ))}
        </View>
      )}
      <View
        pointerEvents="box-none"
        style={[a.flex_row, a.align_center, a.justify_between]}>
        <CircleChromeButton
          testID="galleryViewerClose"
          icon={CloseIcon}
          label={l`Close gallery`}
          onPress={onClose}
        />
        {hasPaging && (
          <Text
            testID="galleryViewerCount"
            accessibilityLabel={l({
              message: `Photo ${position} of ${total}`,
              comment:
                'Accessibility label for which photo of a gallery is showing.',
            })}
            accessibilityHint=""
            style={[
              a.text_sm,
              a.font_semi_bold,
              {color: t.palette.white, fontVariant: ['tabular-nums']},
            ]}>
            {l({
              message: `${position} / ${total}`,
              comment:
                'Which photo of a gallery is showing, e.g. “2 / 5”. Keep it short.',
            })}
          </Text>
        )}
      </View>
    </View>
  )
}
