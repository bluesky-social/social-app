import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {type NavigationProp} from '#/lib/routes/types'
import {shareUrl} from '#/lib/sharing'
import {useRequireAuth, useSession} from '#/state/session'
import * as ActionButton from '#/components/atmosphere/ActionButton'
import {AppThemeProvider} from '#/components/atmosphere/AppThemeProvider'
import {useAtmosphereFeedback} from '#/components/atmosphere/feedFeedback'
import {useAtmosphereContentContext} from '#/components/atmosphere/metrics/context'
import {type AtmosphereMenu} from '#/components/atmosphere/metrics/types'
import {useDialogControl} from '#/components/Dialog'
import {SendViaChatDialog} from '#/components/dms/dialogs/ShareViaChatDialog'
import {HoverTooltip} from '#/components/HoverTooltip'
import {ArrowOutOfBoxModified_Stroke2_Corner2_Rounded as ArrowOutOfBoxIcon} from '#/components/icons/ArrowOutOfBox'
import {ArrowShareRight_Stroke2_Corner2_Rounded as ShareIcon} from '#/components/icons/ArrowShareRight'
import {Mark as BlueskyIcon} from '#/components/icons/brands/Mark'
import {ChainLink_Stroke2_Corner0_Rounded as ChainLinkIcon} from '#/components/icons/ChainLink'
import {PaperPlane_Stroke2_Corner0_Rounded as PaperPlaneIcon} from '#/components/icons/PaperPlane'
import * as Menu from '#/components/Menu'
import {useAgeAssurance} from '#/ageAssurance'
import {useAnalytics} from '#/analytics'
import {type Metrics} from '#/analytics/metrics'
import {IS_WEB} from '#/env'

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

/** Sharing actions shared by the dedicated share and overflow menus. */
export function useAtmosphereShareMenu(
  {uri}: {uri: string},
  /** The menu the items are in, for metrics. */
  menu: AtmosphereMenu,
) {
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const {hasSession} = useSession()
  const aa = useAgeAssurance()
  const requireAuth = useRequireAuth()
  const {openComposer} = useOpenComposer()
  const sendViaChatControl = useDialogControl()
  const sendFeedback = useAtmosphereFeedback()
  const ax = useAnalytics()
  const content = useAtmosphereContentContext()
  const logAction = (action: Metrics['atmosphere:menu:action']['action']) => {
    if (!content) return
    ax.metric('atmosphere:menu:action', {...content, menu, action})
  }
  const canSendViaChat = hasSession && aa.state.access === aa.Access.Full
  const shareLabel = IS_WEB ? l`Copy link` : l`Share`

  return {
    items: (
      <Menu.Group>
        <Menu.Item
          testID="atmosphereCardShare"
          label={shareLabel}
          onPress={() => {
            logAction(IS_WEB ? 'copyLink' : 'share')
            sendFeedback?.('app.bsky.feed.defs#interactionShare')
            void shareUrl(uri)
          }}>
          <Menu.ItemText>{shareLabel}</Menu.ItemText>
          <Menu.ItemIcon
            icon={IS_WEB ? ChainLinkIcon : ArrowOutOfBoxIcon}
            position="right"
          />
        </Menu.Item>
        <Menu.Item
          testID="atmosphereCardCreatePost"
          label={l`Create post`}
          onPress={() => {
            logAction('createPost')
            requireAuth(() => openComposer({text: uri, logContext: 'Other'}))
          }}>
          <Menu.ItemText>{l`Post to Bluesky`}</Menu.ItemText>
          <Menu.ItemIcon icon={BlueskyIcon} position="right" />
        </Menu.Item>
        {canSendViaChat && (
          <Menu.Item
            testID="atmosphereCardSendViaChat"
            label={l`Send via chat`}
            onPress={() => {
              logAction('sendViaChat')
              sendViaChatControl.open()
            }}>
            <Menu.ItemText>{l`Send via chat`}</Menu.ItemText>
            <Menu.ItemIcon icon={PaperPlaneIcon} position="right" />
          </Menu.Item>
        )}
      </Menu.Group>
    ),
    /* Keep outside Menu.Outer so the picker survives the menu closing. */
    dialog: (
      <SendViaChatDialog
        control={sendViaChatControl}
        onSelectChat={conversation => {
          sendFeedback?.('app.bsky.feed.defs#interactionShare')
          navigation.navigate('MessagesConversation', {
            conversation,
            text: uri,
          })
        }}
      />
    ),
  }
}
