import {useLingui} from '@lingui/react/macro'

import * as ActionButton from '#/components/atmosphere/ActionButton'
import {AppThemeProvider} from '#/components/atmosphere/AppThemeProvider'
import {useAtmosphereContentContext} from '#/components/atmosphere/metrics/context'
import {useAtmosphereShareMenu} from '#/components/atmosphere/useAtmosphereShareMenu'
import {HoverTooltip} from '#/components/HoverTooltip'
import {ArrowShareRight_Stroke2_Corner2_Rounded as ShareIcon} from '#/components/icons/ArrowShareRight'
import * as Menu from '#/components/Menu'
import {useAnalytics} from '#/analytics'

/** A card's sharing actions, separate from its overflow menu. */
export function AtmosphereShareMenu({item}: {item: {uri: string}}) {
  const {t: l} = useLingui()
  const label = l`Share`
  const triggerLabel = l`Open share menu`
  const {items, dialog} = useAtmosphereShareMenu(item, 'share')
  const menuControl = Menu.useMenuControl()
  const ax = useAnalytics()
  const content = useAtmosphereContentContext()
  const loggedMenuControl: Menu.MenuControlProps = {
    ...menuControl,
    open: (...args) => {
      if (content)
        ax.metric('atmosphere:menu:opened', {...content, menu: 'share'})
      menuControl.open(...args)
    },
  }
  /** Article and gallery views do not expose share counts yet. */
  const count: string | undefined = undefined

  return (
    <Menu.Root control={loggedMenuControl}>
      <Menu.Trigger label={triggerLabel}>
        {({props}) => (
          <HoverTooltip label={label} color="subtle">
            <ActionButton.Root
              {...props}
              testID="atmosphereShareMenuTrigger"
              label={triggerLabel}>
              <ActionButton.Icon icon={ShareIcon} />
              {count && <ActionButton.Count>{count}</ActionButton.Count>}
            </ActionButton.Root>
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
