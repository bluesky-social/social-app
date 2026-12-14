import {useLingui} from '@lingui/react/macro'

import {useAtmosphereContentContext} from '#/screens/Atmosphere/metrics/context'
import {
  ACTION_PILL_HIT_SLOP,
  ActionPill,
} from '#/components/atmosphere/ActionPill'
import {AppThemeProvider} from '#/components/atmosphere/AppThemeProvider'
import {useAtmosphereShareMenu} from '#/components/atmosphere/useAtmosphereShareMenu'
import {Button} from '#/components/Button'
import {HoverTooltip} from '#/components/HoverTooltip'
import {ArrowShareRight_Stroke2_Corner2_Rounded as ShareIcon} from '#/components/icons/ArrowShareRight'
import * as Menu from '#/components/Menu'
import {useAnalytics} from '#/analytics'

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
              hitSlop={ACTION_PILL_HIT_SLOP}>
              {({hovered, focused, pressed}) => (
                <ActionPill
                  icon={ShareIcon}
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
