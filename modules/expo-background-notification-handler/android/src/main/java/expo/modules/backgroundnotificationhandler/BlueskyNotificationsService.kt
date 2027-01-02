package expo.modules.backgroundnotificationhandler

import android.content.Context
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.interfaces.PresentationDelegate

/**
 * Replaces expo-notifications' broadcast receiver so we can change how
 * notifications are built. expo dispatches its work to the highest-priority
 * receiver for its action, and registers its own at priority -1, so ours
 * takes over by being registered at the default priority in this module's
 * AndroidManifest.xml - the same as `BlueskyFirebaseMessagingService`.
 */
class BlueskyNotificationsService : NotificationsService() {
  override fun getPresentationDelegate(context: Context): PresentationDelegate = BlueskyPresentationDelegate(context)
}
