package expo.modules.backgroundnotificationhandler

import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.triggers.FirebaseNotificationTrigger

internal const val CONVERSATION_SHORTCUT_ID_PREFIX = "chat:"

/**
 * A `chat-message` or `chat-reaction` push, which is shown as a message in a
 * conversation. The data keys match what `modules/BlueskyNSE` reads on iOS.
 */
internal class ChatPush(
  val convoId: String,
  val recipientDid: String,
  val recipientName: String,
  val senderName: String,
  val senderKey: String,
  val senderAvatarUrl: String?,
  val isGroup: Boolean,
  val groupName: String?,
  val text: String,
  val timestamp: Long,
) {
  /**
   * Includes the recipient, so that two signed-in accounts in the same group
   * chat get separate conversations.
   */
  val shortcutId get() = shortcutIdPrefix(recipientDid) + convoId

  companion object {
    fun shortcutIdPrefix(recipientDid: String) = "$CONVERSATION_SHORTCUT_ID_PREFIX$recipientDid:"

    fun from(notification: Notification): ChatPush? {
      val trigger = notification.notificationRequest.trigger as? FirebaseNotificationTrigger ?: return null
      val data = trigger.remoteMessage.data
      val reason = data["reason"]
      if (reason != "chat-message" && reason != "chat-reaction") return null

      val convoId = data["convoId"].nonBlank() ?: return null
      val recipientDid = data["recipientDid"].nonBlank() ?: return null
      val content = notification.notificationRequest.content
      val title = content.title.nonBlank()
      val message = content.text.nonBlank()

      // System messages (`messageKind` other than "message") describe
      // themselves in the title, and chat requests have no message text.
      // For reactions, `messageKind` is the reacted-to message's.
      val isSystemMessage = reason == "chat-message" && data["messageKind"].let { it != null && it != "message" }
      val text = (if (isSystemMessage) title else message ?: title) ?: return null

      val senderHandle = data["senderHandle"].nonBlank()
      val senderName = data["senderDisplayName"].nonBlank() ?: senderHandle ?: title ?: return null

      return ChatPush(
        convoId = convoId,
        recipientDid = recipientDid,
        recipientName = data["recipientDisplayName"].nonBlank() ?: data["recipientHandle"].nonBlank() ?: recipientDid,
        senderName = senderName,
        senderKey = senderHandle ?: senderName,
        senderAvatarUrl = data["senderAvatarUrl"].nonBlank(),
        isGroup = data["convoKind"] == "group",
        groupName = data["groupName"].nonBlank(),
        text = text,
        timestamp = notification.originDate.time,
      )
    }

    private fun String?.nonBlank() = this?.takeIf { it.isNotBlank() }
  }
}
