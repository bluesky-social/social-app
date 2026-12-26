import {useEffect} from 'react'
import * as Notifications from 'expo-notifications'
import {AtUri, isAtUriString, isValidDid} from '@atproto/syntax'
import {
  CommonActions,
  type NavigationState,
  useNavigation,
} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {useAccountSwitcher} from '#/lib/hooks/useAccountSwitcher'
import {
  moderationPushDestination,
  type ModerationPushPayload,
  parseModerationPush,
} from '#/lib/notifications/moderation'
import {logger as notyLogger} from '#/lib/notifications/util'
import {getMessagesNavigationAction} from '#/lib/routes/navigation'
import {type NavigationProp} from '#/lib/routes/types'
import {emitPushNotificationOpened} from '#/state/events'
import {useCurrentConvoId} from '#/state/messages/current-convo-id'
import {type SessionAccount, useSession} from '#/state/session'
import {useLoggedOutViewControls} from '#/state/shell/logged-out'
import {useCloseAllActiveElements} from '#/state/util'
import {useAnalytics} from '#/analytics'
import {IS_ANDROID, IS_IOS} from '#/env'
import {
  isNavigationReady,
  navigate,
  navigateToPath,
  resetToTab,
} from '#/Navigation'
import {router} from '#/routes'

export type NotificationReason =
  | 'like'
  | 'repost'
  | 'follow'
  | 'mention'
  | 'reply'
  | 'quote'
  | 'chat-message'
  | 'chat-reaction'
  | 'chat-added-to-group'
  | 'chat-removed-from-group'
  | 'chat-join-request-rejected'
  | 'starterpack-joined'
  | 'like-via-repost'
  | 'repost-via-repost'
  | 'verified'
  | 'unverified'
  | 'subscribed-post'
  | 'moderation-inbox'

type ChatNotificationReason = Extract<NotificationReason, `chat-${string}`>

export type SocialNotificationPayload = {
  reason: Exclude<
    NotificationReason,
    ChatNotificationReason | 'moderation-inbox'
  >
  uri: string
  subject: string
  recipientDid?: string
}

/**
 * Manually overridden type, but retains the possibility of
 * `notification.request.trigger.payload` being `undefined`, as specified in
 * the source types.
 */
export type NotificationPayload =
  | undefined
  | SocialNotificationPayload
  | ModerationPushPayload
  | {
      reason: 'chat-message'
      convoId: string
      messageId: string
      recipientDid: string
    }
  | {
      reason: 'chat-reaction'
      convoId: string
      messageId: string
      recipientDid: string
    }
  | {
      reason:
        | 'chat-added-to-group'
        | 'chat-removed-from-group'
        | 'chat-join-request-rejected'
      convoId: string
      recipientDid: string
    }

export type ChatNotificationPayload = Extract<
  NonNullable<NotificationPayload>,
  {reason: ChatNotificationReason}
>

export function isChatNotificationPayload(
  payload: NonNullable<NotificationPayload>,
): payload is ChatNotificationPayload {
  return payload.reason.startsWith('chat-')
}

export function isModerationNotificationPayload(
  payload: NonNullable<NotificationPayload>,
): payload is ModerationPushPayload {
  return payload.reason === 'moderation-inbox'
}

export function isSocialNotificationPayload(
  payload: NonNullable<NotificationPayload>,
): payload is SocialNotificationPayload {
  return (
    !isChatNotificationPayload(payload) &&
    !isModerationNotificationPayload(payload)
  )
}

const REASONS_WITH_RECIPIENT_SUBJECT = new Set<
  SocialNotificationPayload['reason']
>([
  'like',
  'repost',
  'like-via-repost',
  'repost-via-repost',
  'reply',
  'quote',
  'starterpack-joined',
])

/**
 * Resolves the intended recipient DID for a push payload. Prefers the explicit
 * `recipientDid` field when present; for social notification reasons whose
 * `subject` AT-URI belongs to the recipient, falls back to `subject`'s DID host
 * so switching still works when the server omits `recipientDid`.
 */
function resolveNotificationRecipient(
  payload: NonNullable<NotificationPayload>,
): {did: string; explicit: boolean} | null {
  if (payload.recipientDid) {
    return {did: payload.recipientDid, explicit: true}
  }
  if (
    !isSocialNotificationPayload(payload) ||
    !REASONS_WITH_RECIPIENT_SUBJECT.has(payload.reason) ||
    !payload.subject ||
    !isAtUriString(payload.subject, {strict: false})
  ) {
    return null
  }
  const {host} = new AtUri(payload.subject)
  return isValidDid(host) ? {did: host, explicit: false} : null
}

/**
 * If a push payload targets an account other than the active one, stores it
 * for replay after the switch and starts switching accounts (or opens the
 * sign-in flow if that account is not signed in). Returns `true` when the
 * caller should stop handling the notification on the current account.
 */
export function switchAccountForNotification({
  payload,
  currentDid,
  accounts,
  pendingDid,
  closeAllActiveElements,
  onPressSwitchAccount,
  setShowLoggedOut,
}: {
  payload: NonNullable<NotificationPayload>
  currentDid: string | undefined
  accounts: SessionAccount[]
  pendingDid?: string | null
  closeAllActiveElements: () => void
  onPressSwitchAccount: (
    account: SessionAccount,
    logContext: 'Notification',
  ) => Promise<void> | void
  setShowLoggedOut: (show: boolean) => void
}): boolean {
  const recipient = resolveNotificationRecipient(payload)
  if (!recipient || recipient.did === currentDid) {
    return false
  }
  const account = accounts.find(a => a.did === recipient.did)
  /*
   * Only open the logged-out sign-in flow when `recipientDid` was explicitly
   * sent by the server. If the DID was inferred from `subject`, avoid
   * disrupting the user when that account is not signed in locally.
   */
  if (!account && !recipient.explicit) {
    return false
  }
  /*
   * A switch already in progress cannot be redirected to another account.
   * Preserve its destination until the switch finishes.
   */
  if (pendingDid && pendingDid !== recipient.did) {
    return true
  }
  storePayloadForAccountSwitch(payload)
  if (pendingDid) {
    return true
  }
  closeAllActiveElements()
  if (account) {
    void onPressSwitchAccount(account, 'Notification')
  } else {
    setShowLoggedOut(true)
  }
  return true
}

const DEFAULT_HANDLER_OPTIONS = {
  shouldShowBanner: false,
  shouldShowList: false,
  shouldPlaySound: false,
  shouldSetBadge: true,
} satisfies Notifications.NotificationBehavior

/**
 * Cached notification payload if we handled a notification while the user was
 * using a different account. This is consumed after we finish switching
 * accounts.
 */
let storedAccountSwitchPayload: NotificationPayload

/**
 * Used to ensure we don't handle the same notification twice
 */
let lastHandledNotification: {identifier: string; date: number} | undefined

/**
 * Clear the tapped push and other ordinary pushes without clearing moderation
 * alerts, which lead to separate items in the moderation inbox.
 */
async function dismissOpenedPush(identifier: string, moderation: boolean) {
  await Notifications.dismissNotificationAsync(identifier)
  if (moderation) return

  const presented = await Notifications.getPresentedNotificationsAsync()
  await Promise.all(
    presented.flatMap(notification => {
      const {request} = notification
      if (
        request.identifier === identifier ||
        !request.trigger ||
        typeof request.trigger !== 'object' ||
        !('type' in request.trigger) ||
        request.trigger.type !== 'push'
      ) {
        return []
      }
      const data = IS_IOS ? request.trigger.payload : request.content.data
      if (
        data &&
        typeof data.reason === 'string' &&
        data.reason !== 'moderation-inbox'
      ) {
        return [Notifications.dismissNotificationAsync(request.identifier)]
      }
      return []
    }),
  )
}

export function useNotificationsHandler() {
  const ax = useAnalytics()
  const queryClient = useQueryClient()
  // eslint-disable-next-line react-compiler/react-compiler
  const logger = ax.logger.useChild(ax.logger.Context.Notifications)
  const {currentAccount, accounts} = useSession()
  const {onPressSwitchAccount, pendingDid} = useAccountSwitcher()
  const navigation = useNavigation<NavigationProp>()
  const {currentConvoId} = useCurrentConvoId()
  const {setShowLoggedOut} = useLoggedOutViewControls()
  const closeAllActiveElements = useCloseAllActiveElements()

  useEffect(() => {
    const handleNotification = (payload?: NotificationPayload) => {
      if (!payload) return

      if (isModerationNotificationPayload(payload)) {
        if (
          switchAccountForNotification({
            payload,
            currentDid: currentAccount?.did,
            accounts,
            pendingDid,
            closeAllActiveElements,
            onPressSwitchAccount,
            setShowLoggedOut,
          })
        ) {
          return
        }
        void queryClient.invalidateQueries({
          queryKey: ['moderation-inbox', {did: payload.recipientDid}],
        })
        void navigate(moderationPushDestination(payload))
        return
      }

      if (isChatNotificationPayload(payload)) {
        logger.debug(`useNotificationsHandler: handling chat notification`, {
          payload,
        })

        if (
          switchAccountForNotification({
            payload,
            currentDid: currentAccount?.did,
            accounts,
            pendingDid,
            closeAllActiveElements,
            onPressSwitchAccount,
            setShowLoggedOut,
          })
        ) {
          return
        } else if (
          payload.reason === 'chat-message' ||
          payload.reason === 'chat-reaction' ||
          payload.reason === 'chat-added-to-group'
        ) {
          // chat-added-to-group routes to the convo because the recipient was
          // just added and now has access.
          navigation.dispatch((state: NavigationState) => {
            if (state.routes[0].name === 'Messages') {
              if (
                state.routes[state.routes.length - 1].name ===
                'MessagesConversation'
              ) {
                return CommonActions.reset({
                  ...state,
                  routes: [
                    ...state.routes.slice(0, state.routes.length - 1),
                    {
                      name: 'MessagesConversation',
                      params: {
                        conversation: payload.convoId,
                      },
                    },
                  ],
                })
              } else {
                return CommonActions.navigate('MessagesConversation', {
                  conversation: payload.convoId,
                })
              }
            } else {
              return getMessagesNavigationAction({
                pushToConversation: payload.convoId,
              })
            }
          })
        } else {
          // chat-removed-from-group, chat-join-request-rejected: the convo is
          // no longer accessible to the recipient, so just open the list.
          navigation.dispatch(getMessagesNavigationAction())
        }
      } else {
        const url = notificationToURL(payload)
        if (!url) return

        if (
          switchAccountForNotification({
            payload,
            currentDid: currentAccount?.did,
            accounts,
            pendingDid,
            closeAllActiveElements,
            onPressSwitchAccount,
            setShowLoggedOut,
          })
        ) {
          return
        }

        // The Notifications screen refreshes itself, as it decides what's seen
        emitPushNotificationOpened()

        if (url === '/notifications') {
          resetToTab('Notifications')
        } else {
          const [screen, params] = router.matchPath(url)
          void navigateToPath(url)
          logger.debug(`useNotificationsHandler: navigate`, {
            screen,
            params,
          })
        }
      }
    }

    Notifications.setNotificationHandler({
      handleNotification: e => {
        const payload = getNotificationPayload(e)

        if (!payload) return Promise.resolve(DEFAULT_HANDLER_OPTIONS)

        if (isModerationNotificationPayload(payload)) {
          void queryClient.invalidateQueries({
            queryKey: ['moderation-inbox', {did: payload.recipientDid}],
          })
          return Promise.resolve({
            shouldShowList: true,
            shouldShowBanner: true,
            shouldPlaySound: false,
            shouldSetBadge: false,
          } satisfies Notifications.NotificationBehavior)
        }

        logger.debug('useNotificationsHandler: incoming', {
          reason: payload.reason,
        })

        if (
          isChatNotificationPayload(payload) &&
          payload.recipientDid === currentAccount?.did
        ) {
          // chat-removed-from-group / chat-join-request-rejected always alert,
          // even if the recipient is currently viewing the affected convo -
          // they need to know they were removed/rejected.
          const shouldAlert =
            payload.reason === 'chat-removed-from-group' ||
            payload.reason === 'chat-join-request-rejected' ||
            payload.convoId !== currentConvoId
          return Promise.resolve({
            shouldShowList: shouldAlert,
            shouldShowBanner: shouldAlert,
            /*
             * On Android, the chat channel's settings decide the sound. If
             * this is false, expo silences the notification, which also stops
             * Android showing it as a banner. But if nothing is shown, expo
             * plays a sound by itself, so only allow it when alerting.
             */
            shouldPlaySound: IS_ANDROID && shouldAlert,
            shouldSetBadge: false,
          } satisfies Notifications.NotificationBehavior)
        }

        return Promise.resolve(DEFAULT_HANDLER_OPTIONS)
      },
    })

    const responseReceivedListener =
      Notifications.addNotificationResponseReceivedListener(e => {
        const {identifier} = e.notification.request
        const {date} = e.notification
        if (
          lastHandledNotification?.identifier === identifier &&
          lastHandledNotification.date === date
        )
          return
        lastHandledNotification = {identifier, date}

        logger.debug('useNotificationsHandler: response received', {
          actionIdentifier: e.actionIdentifier,
        })

        if (e.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
          return
        }

        const payload = getNotificationPayload(e.notification)

        if (payload) {
          logger.debug(
            'User pressed a notification, opening notifications tab',
            {},
          )
          ax.metric('notifications:openApp', {
            reason: payload.reason,
            causedBoot: false,
          })

          if (!isModerationNotificationPayload(payload)) {
            logger.debug('Notifications: handleNotification', {
              content: e.notification.request.content,
              payload: payload,
            })
          }

          handleNotification(payload)
          void dismissOpenedPush(
            identifier,
            isModerationNotificationPayload(payload),
          ).catch(error => {
            notyLogger.error('useNotificationsHandler: error dismissing push', {
              error,
            })
          })
          // Also clear the native `lastResponse` cache. Otherwise a subsequent
          // `getLastNotificationResponse()` (e.g. on an account-switch remount,
          // which re-runs `handlePushNotificationEntry`) would replay this
          // payload and ping-pong the user back to the previous account/chat.
          try {
            Notifications.clearLastNotificationResponse()
          } catch (error) {
            notyLogger.error(
              `useNotificationsHandler: error clearing notification response`,
              {error},
            )
          }
        } else {
          logger.error('useNotificationsHandler: received no payload', {
            identifier: e.notification.request.identifier,
          })
        }
      })

    // Whenever there's a stored payload, that means we had to switch accounts before handling the notification.
    // Whenever currentAccount changes, we should try to handle it again.
    const storedRecipientDid = storedAccountSwitchPayload
      ? resolveNotificationRecipient(storedAccountSwitchPayload)?.did
      : undefined
    if (
      storedAccountSwitchPayload &&
      storedRecipientDid &&
      (isChatNotificationPayload(storedAccountSwitchPayload) ||
        isNavigationReady()) &&
      currentAccount?.did === storedRecipientDid
    ) {
      const payload = storedAccountSwitchPayload
      storedAccountSwitchPayload = undefined
      handleNotification(payload)
    }

    return () => {
      responseReceivedListener.remove()
    }
  }, [
    ax,
    logger,
    currentAccount,
    currentConvoId,
    accounts,
    closeAllActiveElements,
    currentAccount?.did,
    navigation,
    onPressSwitchAccount,
    pendingDid,
    queryClient,
    setShowLoggedOut,
  ])
}

export function storePayloadForAccountSwitch(payload: NotificationPayload) {
  storedAccountSwitchPayload = payload
}

export function takeStoredModerationPush(did?: string) {
  const payload = storedAccountSwitchPayload
  if (
    !payload ||
    !isModerationNotificationPayload(payload) ||
    payload.recipientDid !== did
  ) {
    return undefined
  }
  storedAccountSwitchPayload = undefined
  return payload
}

export function takeStoredSocialPush(did?: string) {
  const payload = storedAccountSwitchPayload
  if (
    !payload ||
    !did ||
    !isSocialNotificationPayload(payload) ||
    resolveNotificationRecipient(payload)?.did !== did
  ) {
    return undefined
  }
  storedAccountSwitchPayload = undefined
  return payload
}

export function getNotificationPayload(
  e: Notifications.Notification,
): NotificationPayload | null {
  if (
    e.request.trigger == null ||
    typeof e.request.trigger !== 'object' ||
    !('type' in e.request.trigger) ||
    e.request.trigger.type !== 'push'
  ) {
    return null
  }

  const payload = (
    IS_IOS ? e.request.trigger.payload : e.request.content.data
  ) as NotificationPayload

  if (payload?.reason === 'moderation-inbox') {
    return parseModerationPush(payload)
  }
  if (payload && payload.reason) {
    return payload
  } else {
    if (payload) {
      notyLogger.debug('getNotificationPayload: received unknown payload', {
        payload,
        identifier: e.request.identifier,
      })
    }
    return null
  }
}

export function notificationToURL(payload: NotificationPayload): string | null {
  switch (payload?.reason) {
    case 'like':
    case 'repost':
    case 'like-via-repost':
    case 'repost-via-repost': {
      const urip = new AtUri(payload.subject)
      if (urip.collection === 'app.bsky.feed.post') {
        return `/profile/${urip.host}/post/${urip.rkey}`
      } else {
        return '/notifications'
      }
    }
    case 'reply':
    case 'quote':
    case 'mention':
    case 'subscribed-post': {
      const urip = new AtUri(payload.uri)
      if (urip.collection === 'app.bsky.feed.post') {
        return `/profile/${urip.host}/post/${urip.rkey}`
      } else {
        return '/notifications'
      }
    }
    case 'follow':
    case 'starterpack-joined': {
      const urip = new AtUri(payload.uri)
      return `/profile/${urip.host}`
    }
    case 'chat-message':
    case 'chat-reaction':
    case 'chat-added-to-group':
    case 'chat-removed-from-group':
    case 'chat-join-request-rejected':
      // should be handled separately
      return null
    case 'verified':
    case 'unverified':
      return '/notifications'
    default:
      // do nothing if we don't know what to do with it
      return null
  }
}
