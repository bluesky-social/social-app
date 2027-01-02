package expo.modules.backgroundnotificationhandler

import android.content.Context
import android.util.Log
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate

class BlueskyPresentationDelegate(
  context: Context,
) : ExpoPresentationDelegate(context) {
  override suspend fun createNotification(
    notification: Notification,
    notificationBehavior: NotificationBehaviorRecord?,
  ): android.app.Notification {
    val base = super.createNotification(notification, notificationBehavior)
    val push = ChatPush.from(notification) ?: return base
    return try {
      ConversationNotifications(context).build(base, push, notification.notificationRequest.identifier)
    } catch (e: Exception) {
      Log.e("BlueskyPresentationDelegate", "Couldn't show chat push as a conversation", e)
      base
    }
  }
}
