import BackgroundNotificationHandler from '@bsky.app/expo-background-notification-handler'

import {logger} from '#/lib/notifications/util'
import {IS_ANDROID} from '#/env'

/**
 * On Android, each DM notification publishes a shortcut for its conversation,
 * which the system lists in places like its conversation settings and
 * widgets. Remove them when an account signs out, so its contacts don't
 * linger there. Omit the DID to remove every account's.
 */
export function removeConversationShortcuts(accountDid?: string) {
  if (!IS_ANDROID) return
  BackgroundNotificationHandler.removeConversationShortcutsAsync(
    accountDid,
  ).catch(error => {
    logger.error('removeConversationShortcuts: failed', {safeMessage: error})
  })
}
