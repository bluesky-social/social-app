package expo.modules.backgroundnotificationhandler

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.content.LocusIdCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.core.os.bundleOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.max
import kotlin.math.roundToInt

private const val TAG = "ConversationNotifications"

/**
 * Notification extra holding the conversation's shortcut ID, used to find a
 * conversation's earlier notification on every Android version.
 */
private const val EXTRA_CONVERSATION_SHORTCUT_ID = "bsky.conversationShortcutId"

private const val MAX_MESSAGES = 6

/**
 * The push is handled in a broadcast receiver whose time is up once the
 * notification is posted, so the avatar has to arrive quickly or not at all.
 */
private const val AVATAR_TIMEOUT_MS = 2_500
private const val AVATAR_MAX_SIZE_PX = 192

/**
 * Turns chat pushes into conversation notifications: `MessagingStyle` with a
 * `Person` for the sender, linked to a long-lived conversation shortcut. This
 * is what Android needs to show them in the conversation section, with the
 * sender's avatar, and to let users prioritise a conversation.
 */
internal class ConversationNotifications(
  private val context: Context,
) {
  private val notificationManager = NotificationManagerCompat.from(context)

  /**
   * Rebuilds expo's notification, which keeps its content intent and the
   * marshalled request that `getPresentedNotificationsAsync` reads, and folds
   * in the messages of the conversation's notification that's already showing.
   */
  suspend fun build(
    base: android.app.Notification,
    push: ChatPush,
    tag: String,
  ): android.app.Notification {
    val avatar = downloadAvatar(push.senderAvatarUrl)
    val sender =
      Person
        .Builder()
        .setName(push.senderName)
        .setKey(push.senderKey)
        .setIcon(avatar?.let { IconCompat.createWithBitmap(it) })
        .build()
    pushShortcut(push, sender, avatar)

    // expo posts every push under its own tag, so replace the conversation's
    // earlier notification by cancelling it rather than by reposting over it.
    val previous =
      notificationManager.activeNotifications.filter {
        it.tag != tag &&
          it.notification.extras.getString(EXTRA_CONVERSATION_SHORTCUT_ID) == push.shortcutId
      }
    val messages =
      previous
        .flatMap {
          NotificationCompat.MessagingStyle
            .extractMessagingStyleFromNotification(it.notification)
            ?.messages
            .orEmpty()
        }.plus(NotificationCompat.MessagingStyle.Message(push.text, push.timestamp, sender))
        .sortedBy { it.timestamp }
        .takeLast(MAX_MESSAGES)

    val user =
      Person
        .Builder()
        .setName(push.recipientName)
        .setKey(push.recipientDid)
        .build()
    val style = NotificationCompat.MessagingStyle(user)
    if (push.isGroup) {
      style.setGroupConversation(true)
      style.setConversationTitle(push.groupName)
    }
    messages.forEach { style.addMessage(it) }

    val notification =
      NotificationCompat
        .Builder(context, base)
        .setContentTitle(if (push.isGroup) push.groupName ?: push.senderName else push.senderName)
        .setContentText(push.text)
        .setStyle(style)
        .setCategory(NotificationCompat.CATEGORY_MESSAGE)
        .setShortcutId(push.shortcutId)
        .setLocusId(LocusIdCompat(push.shortcutId))
        .addExtras(bundleOf(EXTRA_CONVERSATION_SHORTCUT_ID to push.shortcutId))
        .build()

    previous.forEach { notificationManager.cancel(it.tag, it.id) }
    return notification
  }

  private fun pushShortcut(
    push: ChatPush,
    sender: Person,
    avatar: Bitmap?,
  ) {
    try {
      val label = if (push.isGroup) push.groupName ?: push.senderName else push.senderName
      val shortcut =
        ShortcutInfoCompat
          .Builder(context, push.shortcutId)
          .setShortLabel(label)
          .setLongLived(true)
          .setLocusId(LocusIdCompat(push.shortcutId))
          .setIntent(conversationIntent(push.convoId))
          .apply {
            // Keep DM contacts out of the launcher's long-press menu. Before
            // Android 13, ShortcutManagerCompat doesn't publish excluded
            // shortcuts at all, so they'd stop being conversations.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
              setExcludedFromSurfaces(ShortcutInfoCompat.SURFACE_LAUNCHER)
            }
            if (!push.isGroup) setPerson(sender)
            avatar?.let { setIcon(adaptiveIcon(it)) }
          }.build()
      ShortcutManagerCompat.pushDynamicShortcut(context, shortcut)
    } catch (e: Exception) {
      // Throws while the device is locked after a reboot, for example. The
      // notification still shows, just not as a conversation.
      Log.w(TAG, "Couldn't publish conversation shortcut", e)
    }
  }

  /**
   * Opens the conversation through the app's deep link handling. The link
   * can't say which account the conversation belongs to.
   */
  private fun conversationIntent(convoId: String): Intent {
    val launcher = context.packageManager.getLaunchIntentForPackage(context.packageName)
    return Intent(Intent.ACTION_VIEW, Uri.parse("bluesky://messages/${Uri.encode(convoId)}")).apply {
      val component = launcher?.component
      if (component != null) setComponent(component) else setPackage(context.packageName)
    }
  }

  private suspend fun downloadAvatar(url: String?): Bitmap? {
    if (url == null || !url.startsWith("https://")) return null
    // Matches the iOS notification service extension
    val thumbnailUrl = url.replace("/img/avatar/", "/img/avatar_thumbnail/")
    return withContext(Dispatchers.IO) {
      try {
        val connection = URL(thumbnailUrl).openConnection() as HttpURLConnection
        try {
          connection.connectTimeout = AVATAR_TIMEOUT_MS
          connection.readTimeout = AVATAR_TIMEOUT_MS
          if (connection.responseCode != HttpURLConnection.HTTP_OK) return@withContext null
          connection.inputStream.use { BitmapFactory.decodeStream(it) }?.let { scaleDown(it) }
        } finally {
          connection.disconnect()
        }
      } catch (e: Exception) {
        Log.w(TAG, "Couldn't download avatar", e)
        null
      }
    }
  }

  // Every message in a conversation notification carries its own copy of
  // the sender's avatar, so keep them small.
  private fun scaleDown(bitmap: Bitmap): Bitmap {
    val size = max(bitmap.width, bitmap.height)
    if (size <= AVATAR_MAX_SIZE_PX) return bitmap
    val scale = AVATAR_MAX_SIZE_PX.toFloat() / size
    return Bitmap.createScaledBitmap(
      bitmap,
      (bitmap.width * scale).roundToInt(),
      (bitmap.height * scale).roundToInt(),
      true,
    )
  }

  // Adaptive icons are masked to their middle 72/108ths, so pad the avatar
  // out to keep it whole rather than zoomed in.
  private fun adaptiveIcon(avatar: Bitmap): IconCompat {
    val size = (max(avatar.width, avatar.height) * 108f / 72f).roundToInt()
    val inset = size / 6f
    val padded = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    Canvas(padded).drawBitmap(
      avatar,
      null,
      RectF(inset, inset, size - inset, size - inset),
      Paint(Paint.FILTER_BITMAP_FLAG),
    )
    return IconCompat.createWithAdaptiveBitmap(padded)
  }

  companion object {
    /**
     * Removes the conversation shortcuts for one account's conversations, or
     * for every account's if [accountDid] is null.
     */
    fun removeShortcuts(
      context: Context,
      accountDid: String?,
    ) {
      val prefix = accountDid?.let { ChatPush.shortcutIdPrefix(it) } ?: CONVERSATION_SHORTCUT_ID_PREFIX
      val ids =
        ShortcutManagerCompat
          .getShortcuts(
            context,
            ShortcutManagerCompat.FLAG_MATCH_DYNAMIC or ShortcutManagerCompat.FLAG_MATCH_CACHED,
          ).map { it.id }
          .filter { it.startsWith(prefix) }
      if (ids.isNotEmpty()) {
        ShortcutManagerCompat.removeLongLivedShortcuts(context, ids)
      }
    }
  }
}
