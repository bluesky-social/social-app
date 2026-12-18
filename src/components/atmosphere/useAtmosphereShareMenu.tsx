import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {type NavigationProp} from '#/lib/routes/types'
import {shareUrl} from '#/lib/sharing'
import {useRequireAuth, useSession} from '#/state/session'
import {useAtmosphereFeedback} from '#/components/atmosphere/feedFeedback'
import {useAtmosphereContentContext} from '#/components/atmosphere/metrics/context'
import {type AtmosphereMenu} from '#/components/atmosphere/metrics/types'
import {useDialogControl} from '#/components/Dialog'
import {SendViaChatDialog} from '#/components/dms/dialogs/ShareViaChatDialog'
import {ArrowOutOfBoxModified_Stroke2_Corner2_Rounded as ArrowOutOfBoxIcon} from '#/components/icons/ArrowOutOfBox'
import {Mark as BlueskyIcon} from '#/components/icons/brands/Mark'
import {ChainLink_Stroke2_Corner0_Rounded as ChainLinkIcon} from '#/components/icons/ChainLink'
import {PaperPlane_Stroke2_Corner0_Rounded as PaperPlaneIcon} from '#/components/icons/PaperPlane'
import * as Menu from '#/components/Menu'
import {useAgeAssurance} from '#/ageAssurance'
import {useAnalytics} from '#/analytics'
import {type Metrics} from '#/analytics/metrics'
import {IS_WEB} from '#/env'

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
