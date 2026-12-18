import {useEffect} from 'react'
import {Linking} from 'react-native'
import * as Notifications from 'expo-notifications'
import {useLingui} from '@lingui/react/macro'

import {type NotificationReason} from '#/lib/hooks/useNotificationHandler'
import {logger} from '#/lib/notifications/util'
import {IS_ANDROID} from '#/env'

/**
 * Android notification channel for every chat push. Must match
 * `CHAT_CHANNEL_ID` in the native `BlueskyFirebaseMessagingDelegate`, which
 * assigns chat pushes to it.
 */
export const CHAT_CHANNEL_ID = 'chat'

/**
 * Chat pushes were meant to go to one of these, depending on the in-app chat
 * sound toggle. That never worked on Android, and they've been replaced by
 * {@link CHAT_CHANNEL_ID}, whose sound users can change in system settings.
 */
const LEGACY_CHAT_CHANNEL_IDS = ['chat-messages', 'chat-messages-muted']
/**
 * Deleting a group deletes the channels in it, so this ID must never be
 * reused for a group.
 */
const LEGACY_CHAT_CHANNEL_GROUP_ID = 'chat'

/**
 * expo's fallback channel, for pushes whose channel doesn't exist. It's also
 * FCM's default channel (`defaultChannel` in app.config.js), so the FCM SDK
 * uses it for the pushes it shows itself, rather than making a second
 * "Miscellaneous" channel. FCM only uses it if it exists, so create it up
 * front rather than waiting for expo to create it on first use.
 */
const FALLBACK_CHANNEL_ID = 'expo_notifications_fallback_notification_channel'
const LEGACY_FCM_FALLBACK_CHANNEL_ID = 'fcm_fallback_notification_channel'

const MESSAGES_GROUP_ID = 'messages'
const ACTIVITY_GROUP_ID = 'activity'
const MODERATION_GROUP_ID = 'moderation'

/**
 * Creates the app's Android notification channels, or updates their names if
 * they already exist. Once a channel exists, Android only lets the app change
 * its name and description - the sound, importance and so on belong to the
 * user - so changing those means creating a channel with a new ID.
 */
export function useNotificationChannels() {
  const {t: l} = useLingui()

  useEffect(() => {
    if (!IS_ANDROID) return

    const messagesGroup = l`Messages`
    const chatChannel = l`Chat messages`
    const activityGroup = l`Activity`
    const socialChannels: [NotificationReason, string][] = [
      ['like', l`Likes`],
      ['repost', l`Reposts`],
      ['reply', l`Replies`],
      ['mention', l`Mentions`],
      ['quote', l`Quotes`],
      ['follow', l`New followers`],
      ['like-via-repost', l`Likes of your reposts`],
      ['repost-via-repost', l`Reposts of your reposts`],
      ['subscribed-post', l`Activity from others`],
    ]
    const moderationGroup = l`Moderation`
    const moderationChannel = l`Moderation updates`
    const fallbackChannel = l`Miscellaneous`

    /*
     * Android 17 collapses every channel that isn't in a group into a single
     * "Other" section, so give each channel a group. Create the group first:
     * if it doesn't exist yet, expo creates it with the ID as its name.
     */
    Promise.all([
      Notifications.setNotificationChannelGroupAsync(MESSAGES_GROUP_ID, {
        name: messagesGroup,
      }).then(() => setUpChatChannel(chatChannel)),
      Notifications.setNotificationChannelGroupAsync(ACTIVITY_GROUP_ID, {
        name: activityGroup,
      }).then(() =>
        Promise.all(
          socialChannels.map(([id, name]) =>
            Notifications.setNotificationChannelAsync(id, {
              name,
              groupId: ACTIVITY_GROUP_ID,
              importance: Notifications.AndroidImportance.HIGH,
            }),
          ),
        ),
      ),
      Notifications.setNotificationChannelGroupAsync(MODERATION_GROUP_ID, {
        name: moderationGroup,
      }).then(() =>
        Notifications.setNotificationChannelAsync(
          'moderation-inbox' satisfies NotificationReason,
          {
            name: moderationChannel,
            groupId: MODERATION_GROUP_ID,
            importance: Notifications.AndroidImportance.HIGH,
            showBadge: false,
          },
        ),
      ),
      Notifications.setNotificationChannelAsync(FALLBACK_CHANNEL_ID, {
        name: fallbackChannel,
        importance: Notifications.AndroidImportance.HIGH,
      }).then(() =>
        Notifications.deleteNotificationChannelAsync(
          LEGACY_FCM_FALLBACK_CHANNEL_ID,
        ),
      ),
    ]).catch(error => {
      logger.error('useNotificationChannels: failed to set up channels', {
        safeMessage: error,
      })
    })
  }, [l])
}

async function setUpChatChannel(name: string) {
  await Notifications.setNotificationChannelAsync(CHAT_CHANNEL_ID, {
    name,
    groupId: MESSAGES_GROUP_ID,
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'dm.mp3',
    enableVibrate: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  })

  await Promise.all([
    ...LEGACY_CHAT_CHANNEL_IDS.map(id =>
      Notifications.deleteNotificationChannelAsync(id),
    ),
    Notifications.deleteNotificationChannelGroupAsync(
      LEGACY_CHAT_CHANNEL_GROUP_ID,
    ),
  ])
}

/**
 * Opens the system settings page for one of the app's notification channels,
 * falling back to the app's settings page. Android only.
 */
export async function openNotificationChannelSettings(channelId: string) {
  try {
    await Linking.sendIntent('android.settings.CHANNEL_NOTIFICATION_SETTINGS', [
      {key: 'android.provider.extra.APP_PACKAGE', value: 'xyz.blueskyweb.app'},
      {key: 'android.provider.extra.CHANNEL_ID', value: channelId},
    ])
  } catch {
    void Linking.openSettings()
  }
}
