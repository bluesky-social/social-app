import {Pressable, View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {atoms as a, useBreakpoints, useTheme} from '#/alf'
import {
  getPollThemeShades,
  POLL_THEME_COLORS,
  POLL_THEMES,
  type PollTheme,
} from '#/features/polls/themes'

const SWATCH_SIZE = 28
const RING_GAP = 2
const RING_WIDTH = 2
/** Swatch plus room for the selection ring, so selecting doesn't shift the row. */
const SLOT_SIZE = SWATCH_SIZE + 2 * (RING_GAP + RING_WIDTH)

/**
 * Row of color swatches for the poll's theme, Default first.
 */
export function PollColorBar({
  value,
  onChange,
}: {
  value: PollTheme
  onChange: (theme: PollTheme) => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {gtPhone} = useBreakpoints()
  const haptics = useHaptics()
  const isLight = t.name === 'light'

  const labels: Record<PollTheme, string> = {
    default: l({message: 'Default', context: 'Poll color'}),
    red: l({message: 'Red', context: 'Poll color'}),
    pink: l({message: 'Pink', context: 'Poll color'}),
    orange: l({message: 'Orange', context: 'Poll color'}),
    green: l({message: 'Green', context: 'Poll color'}),
    blue: l({message: 'Blue', context: 'Poll color'}),
    purple: l({message: 'Purple', context: 'Poll color'}),
  }

  /** Each swatch's color; Default is the app's dark grey (light grey in dark mode). */
  const swatchColor = (theme: PollTheme) =>
    theme === 'default'
      ? t.palette.contrast_800
      : getPollThemeShades(POLL_THEME_COLORS[theme], isLight).line

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={l`Poll color`}
      accessibilityHint={l`Choose a color for this poll`}
      // Android drops a plain View from the accessibility tree, and the group's label with it
      collapsable={false}
      style={[
        a.flex_row,
        a.align_center,
        // Phones spread the swatches across the card; wider screens keep them together
        gtPhone ? [a.justify_start, a.gap_lg] : a.justify_between,
      ]}>
      {(['default', ...POLL_THEMES] as PollTheme[]).map(theme => {
        const selected = theme === value
        return (
          <Pressable
            key={theme}
            testID={`pollColor-${theme}`}
            accessibilityRole="radio"
            accessibilityLabel={labels[theme]}
            accessibilityHint={l`Sets the poll’s color`}
            accessibilityState={{selected, checked: selected}}
            // Web reads the checked state from ARIA, not accessibilityState
            aria-checked={selected}
            hitSlop={6}
            onPress={() => {
              if (selected) return
              haptics.selection()
              onChange(theme)
            }}
            style={({pressed}) => [
              a.align_center,
              a.justify_center,
              a.rounded_full,
              {
                width: SLOT_SIZE,
                height: SLOT_SIZE,
                borderWidth: RING_WIDTH,
                borderColor: selected ? swatchColor(value) : 'transparent',
                opacity: pressed ? 0.7 : 1,
              },
            ]}>
            <View
              style={[
                a.rounded_full,
                {
                  width: SWATCH_SIZE,
                  height: SWATCH_SIZE,
                  backgroundColor: swatchColor(theme),
                },
              ]}
            />
          </Pressable>
        )
      })}
    </View>
  )
}
