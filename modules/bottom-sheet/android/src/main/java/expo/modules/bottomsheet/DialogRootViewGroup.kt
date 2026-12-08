package expo.modules.bottomsheet

import android.annotation.SuppressLint
import android.content.Context
import android.view.MotionEvent
import android.view.View
import android.widget.HorizontalScrollView
import android.widget.ScrollView
import com.facebook.react.config.ReactFeatureFlags
import com.facebook.react.uimanager.JSPointerDispatcher
import com.facebook.react.uimanager.JSTouchDispatcher
import com.facebook.react.uimanager.RootView
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.TouchTargetHelper
import com.facebook.react.uimanager.events.EventDispatcher
import com.facebook.react.views.view.ReactViewGroup

// SEE https://github.com/facebook/react-native/blob/309cdea337101cfe2212cfb6abebf1e783e43282/packages/react-native/ReactAndroid/src/main/java/com/facebook/react/views/modal/ReactModalHostView.kt#L378

/**
 * DialogRootViewGroup is the ViewGroup which contains all the children of a Modal. It gets all
 * child information forwarded from [ReactModalHostView] and uses that to create children. It is
 * also responsible for acting as a RootView and handling touch events. It does this the same way
 * as ReactRootView.
 *
 * It doesn't size its children itself. It reports its measured size through
 * [OnSizeChangeListener], and [BottomSheetView] pushes the canvas size into the Fabric shadow
 * tree through ExpoView's state channel.
 */
class DialogRootViewGroup(
  private val context: Context?,
) : ReactViewGroup(context),
  RootView {
  private val jSTouchDispatcher = JSTouchDispatcher(this)
  private var jSPointerDispatcher: JSPointerDispatcher? = null
  private var sizeChangeListener: OnSizeChangeListener? = null

  private var touchInHorizontalScrollView = false

  var eventDispatcher: EventDispatcher? = null

  interface OnSizeChangeListener {
    fun onSizeChange(
      width: Int,
      height: Int,
    )
  }

  init {
    if (ReactFeatureFlags.dispatchPointerEvents) {
      jSPointerDispatcher = JSPointerDispatcher(this)
    }

    fitsSystemWindows = false
  }

  override fun onSizeChanged(
    w: Int,
    h: Int,
    oldw: Int,
    oldh: Int,
  ) {
    super.onSizeChanged(w, h, oldw, oldh)
    sizeChangeListener?.onSizeChange(w, h)
  }

  fun setOnSizeChangeListener(listener: OnSizeChangeListener) {
    sizeChangeListener = listener
  }

  override fun handleException(t: Throwable) {
    reactContext.reactApplicationContext.handleException(RuntimeException(t))
  }

  private val reactContext: ThemedReactContext
    get() = context as ThemedReactContext

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      touchInHorizontalScrollView =
        TouchTargetHelper
          .findTargetPathAndCoordinatesForTouch(event.x, event.y, this, FloatArray(2))
          .firstOrNull { it.getView() is ScrollView || it.getView() is HorizontalScrollView }
          ?.getView() is HorizontalScrollView
    }
    eventDispatcher?.let { jSTouchDispatcher.handleTouchEvent(event, it) }
    eventDispatcher?.let { jSPointerDispatcher?.handleMotionEvent(event, it, true) }
    return super.onInterceptTouchEvent(event)
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    eventDispatcher?.let { jSTouchDispatcher.handleTouchEvent(event, it) }
    eventDispatcher?.let { jSPointerDispatcher?.handleMotionEvent(event, it, false) }
    super.onTouchEvent(event)

    // In case when there is no children interested in handling touch event, we return true from
    // the root view in order to receive subsequent events related to that gesture
    return true
  }

  override fun onInterceptHoverEvent(event: MotionEvent): Boolean {
    eventDispatcher?.let { jSPointerDispatcher?.handleMotionEvent(event, it, true) }
    return super.onHoverEvent(event)
  }

  override fun onHoverEvent(event: MotionEvent): Boolean {
    eventDispatcher?.let { jSPointerDispatcher?.handleMotionEvent(event, it, false) }
    return super.onHoverEvent(event)
  }

  override fun onChildStartedNativeGesture(
    childView: View?,
    ev: MotionEvent,
  ) {
    eventDispatcher?.let { jSTouchDispatcher.onChildStartedNativeGesture(ev, it) }
    eventDispatcher?.let { jSPointerDispatcher?.onChildStartedNativeGesture(childView, ev, it) }
  }

  override fun onChildEndedNativeGesture(
    childView: View,
    ev: MotionEvent,
  ) {
    eventDispatcher?.let { jSTouchDispatcher.onChildEndedNativeGesture(ev, it) }
    jSPointerDispatcher?.onChildEndedNativeGesture()
  }

  override fun requestDisallowInterceptTouchEvent(disallowIntercept: Boolean) {
    /*
     * Never set our own flag, so onInterceptTouchEvent keeps dispatching JS touches. When
     * the innermost scroller under the touch is horizontal, its request is passed up so the
     * sheet doesn't also drag when the swipe drifts vertically. Vertical scrollers' requests
     * aren't: the sheet takes over from those through nested scrolling, and blocking it
     * would stop a fling dismissing it.
     */
    if (touchInHorizontalScrollView) {
      parent?.requestDisallowInterceptTouchEvent(disallowIntercept)
    }
  }
}
