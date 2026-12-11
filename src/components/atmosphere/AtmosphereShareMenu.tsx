import {View} from 'react-native'
import {useReducedMotion} from 'react-native-reanimated'
import {useLingui} from '@lingui/react/macro'

import {useAtmosphereContentContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme, web} from '#/alf'
import {
  CHIP_PADDING_X,
  CHIP_PADDING_Y,
  useActionChip,
} from '#/components/atmosphere/ActionChips'
import {AppThemeProvider} from '#/components/atmosphere/AppThemeProvider'
import {useAtmosphereShareMenu} from '#/components/atmosphere/useAtmosphereShareMenu'
import {Button} from '#/components/Button'
import {HoverTooltip} from '#/components/HoverTooltip'
import {ArrowShareRight_Stroke2_Corner2_Rounded as ShareIcon} from '#/components/icons/ArrowShareRight'
import * as Menu from '#/components/Menu'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'

/** Matches the favorite/recommend button's background and hit target. */
const BUTTON_BG_PADDING = 6

/** A card's sharing actions, separate from its overflow menu. */
export function AtmosphereShareMenu({item}: {item: {uri: string}}) {
  const {t: l} = useLingui()
  const label = l`Share`
  const triggerLabel = l`Open share menu`
  const {items, dialog} = useAtmosphereShareMenu(item)
  const menuControl = Menu.useMenuControl()
  const ax = useAnalytics()
  const content = useAtmosphereContentContext()
  const loggedMenuControl: Menu.MenuControlProps = {
    ...menuControl,
    open: (...args) => {
      if (content) ax.metric('atmosphere:menu:opened', content)
      menuControl.open(...args)
    },
  }
  /** Article and gallery views do not expose share counts yet. */
  const count: string | undefined = undefined

  return (
    <Menu.Root control={loggedMenuControl}>
      <Menu.Trigger label={triggerLabel}>
        {({props}) => (
          <HoverTooltip label={label} color="primary">
            <Button
              {...props}
              testID="atmosphereShareMenuTrigger"
              label={triggerLabel}
              hitSlop={BUTTON_BG_PADDING}>
              {({hovered, focused, pressed}) => (
                <SharePill
                  count={count}
                  hovered={hovered || focused || pressed}
                />
              )}
            </Button>
          </HoverTooltip>
        )}
      </Menu.Trigger>
      {/* Cards can force a theme, but their menus follow the app's. */}
      <AppThemeProvider>
        <Menu.Outer>{items}</Menu.Outer>
        {dialog}
      </AppThemeProvider>
    </Menu.Root>
  )
}

/** Uses the like button's layout, including space for a future count. */
function SharePill({count, hovered}: {count?: string; hovered: boolean}) {
  const t = useTheme()
  const reducedMotion = useReducedMotion()
  const chip = useActionChip()
  if (chip) {
    return (
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.gap_xs,
          a.rounded_full,
          {
            paddingHorizontal: CHIP_PADDING_X,
            paddingVertical: CHIP_PADDING_Y,
            backgroundColor: hovered
              ? chip.activeBackgroundColor
              : chip.backgroundColor,
          },
        ]}>
        <ShareIcon size="sm" fill={chip.color} />
        {count && (
          <Text
            style={[
              a.text_sm,
              a.font_semi_bold,
              {color: chip.color, fontVariant: ['tabular-nums']},
            ]}>
            {count}
          </Text>
        )}
      </View>
    )
  }
  const color = hovered
    ? t.palette.primary_700
    : t.atoms.text_contrast_medium.color

  return (
    <View style={[a.relative, a.flex_row, a.align_center, a.gap_xs]}>
      <View
        style={[
          a.absolute,
          a.rounded_full,
          {
            top: -BUTTON_BG_PADDING,
            bottom: -BUTTON_BG_PADDING,
            left: -BUTTON_BG_PADDING,
            right: count ? -(BUTTON_BG_PADDING + 4) : -BUTTON_BG_PADDING,
          },
          !reducedMotion &&
            web([a.transition_color, a.transition_timing_default]),
          hovered && {backgroundColor: t.palette.primary_50},
        ]}
      />
      <View>
        <ShareIcon size="sm" fill={color} />
      </View>
      {count && (
        <Text
          style={[
            a.text_sm,
            a.font_medium,
            {color, fontVariant: ['tabular-nums']},
          ]}>
          {count}
        </Text>
      )}
    </View>
  )
}
