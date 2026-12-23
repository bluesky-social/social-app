package expo.modules.blueskyswissarmy.splashmask

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.PorterDuff
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.Process
import android.view.Choreographer
import android.view.Surface
import android.view.SurfaceHolder
import android.view.SurfaceView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.pow

/**
 * Picks up from the system splash (a butterfly on a solid colour) by drawing
 * the same picture. On `playing` the logotype fades in and the butterfly
 * contracts a little, then zooms until it uncovers the whole view, while its
 * fill fades out to reveal whatever is rendered underneath.
 *
 * The view itself only draws the still picture. The animation runs on its own
 * thread, in a surface above the window, so it keeps going while the UI thread
 * is busy mounting the app.
 */
class SplashMaskView(
  context: Context,
  appContext: AppContext,
) : ExpoView(context, appContext),
  SurfaceHolder.Callback {
  private val onAnimationStart by EventDispatcher()
  private val onAnimationEnd by EventDispatcher()

  var backdropColor = Color.TRANSPARENT
  var fillColor = Color.WHITE
  var contractDuration = 0.0
  var contractScale = 1.0
  var zoomDuration = 300.0
  var zoomExponent = 2.0
  var logotypeBottom = 0f

  /**
   * Read in `playIfReady`, once all props of an update are set, so the
   * animation never starts with half-applied durations.
   */
  var playing = false

  private val density = resources.displayMetrics.density
  private val stillPainter = SplashPainter(density)
  private val surfaceView = SurfaceView(context)
  private var hasSurface = false
  private var hasDrawnStill = false
  private var isStillVisible = true
  private var animation: Animation? = null

  init {
    setWillNotDraw(false)
    surfaceView.setZOrderOnTop(true)
    surfaceView.holder.setFormat(PixelFormat.TRANSLUCENT)
    surfaceView.holder.addCallback(this)
    addView(surfaceView)
  }

  override fun onLayout(
    changed: Boolean,
    l: Int,
    t: Int,
    r: Int,
    b: Int,
  ) {
    surfaceView.measure(
      MeasureSpec.makeMeasureSpec(r - l, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(b - t, MeasureSpec.EXACTLY),
    )
    surfaceView.layout(0, 0, r - l, b - t)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (!isStillVisible) {
      animation?.isStillCleared = true
      return
    }
    stillPainter.draw(
      canvas,
      width.toFloat(),
      height.toFloat(),
      scale = 1f,
      backdropColor,
      fillColor,
      fillAlpha = 1f,
      logotypeBottom,
      // The system splash can cover this again after it first shows, so anything
      // that isn't in both pictures would flicker.
      logotypeAlpha = 0f,
    )
    // Nothing is drawn until the system splash is told to hide.
    if (!hasDrawnStill) {
      hasDrawnStill = true
      post { playIfReady() }
    }
  }

  fun onPropsUpdated() {
    invalidate()
    playIfReady()
  }

  override fun surfaceCreated(holder: SurfaceHolder) {
    hasSurface = true
    playIfReady()
  }

  override fun surfaceChanged(
    holder: SurfaceHolder,
    format: Int,
    width: Int,
    height: Int,
  ) {}

  // The surface can't be drawn to once this returns.
  override fun surfaceDestroyed(holder: SurfaceHolder) {
    hasSurface = false
    animation?.stop()
  }

  private fun playIfReady() {
    if (!playing || !hasSurface || !hasDrawnStill || animation != null) {
      return
    }
    animation = Animation(surfaceView.holder.surface).also { it.start() }
    onAnimationStart(mapOf())
  }

  private fun hideStill() {
    isStillVisible = false
    invalidate()
  }

  private inner class Animation(
    private val surface: Surface,
  ) : Choreographer.FrameCallback {
    /**
     * Set once the UI thread has drawn a frame without the still picture, and
     * so with the app.
     */
    @Volatile
    var isStillCleared = false

    private val thread = HandlerThread("SplashMask", Process.THREAD_PRIORITY_DISPLAY)
    private val main = Handler(Looper.getMainLooper())
    private val painter = SplashPainter(density)
    private val backdropColor = this@SplashMaskView.backdropColor
    private val fillColor = this@SplashMaskView.fillColor
    private val contractNanos = contractDuration * NANOS_PER_MS
    private val contractScale = this@SplashMaskView.contractScale
    private val zoomNanos = max(zoomDuration, 1.0) * NANOS_PER_MS
    private val zoomExponent = this@SplashMaskView.zoomExponent
    private val logotypeBottom = this@SplashMaskView.logotypeBottom

    private var isStopped = false
    private var frames = 0
    private var startNanos = 0L
    private var zoomStartNanos: Long? = null

    fun start() {
      thread.start()
      Handler(thread.looper).post {
        Choreographer.getInstance().postFrameCallback(this)
      }
    }

    @Synchronized
    fun stop() {
      if (isStopped) {
        return
      }
      isStopped = true
      thread.quitSafely()
      main.post { onAnimationEnd(mapOf()) }
    }

    @Synchronized
    override fun doFrame(now: Long) {
      if (isStopped) {
        return
      }
      if (frames == 0) {
        startNanos = now
      }

      val contract =
        if (contractNanos > 0) ((now - startNanos) / contractNanos).coerceAtMost(1.0) else 1.0
      // Stay contracted for as long as there's no app to reveal.
      if (contract == 1.0 && zoomStartNanos == null && isStillCleared) {
        zoomStartNanos = now
      }
      val zoom = zoomStartNanos?.let { ((now - it) / zoomNanos).coerceAtMost(1.0) } ?: 0.0

      val logotype = easeInOut(((now - startNanos) / LOGOTYPE_FADE_NANOS).coerceAtMost(1.0))

      if (!drawFrame(contract, zoom, logotype) || zoom == 1.0) {
        stop()
        return
      }

      frames++
      // By now the surface is on screen, so this can't uncover the app early.
      if (frames == 3) {
        main.post { hideStill() }
      }
      Choreographer.getInstance().postFrameCallback(this)
    }

    private fun drawFrame(
      contract: Double,
      zoom: Double,
      logotype: Double,
    ): Boolean {
      val canvas =
        try {
          surface.lockHardwareCanvas()
        } catch (_: RuntimeException) {
          return false
        }
      try {
        canvas.drawColor(Color.TRANSPARENT, PorterDuff.Mode.CLEAR)
        if (zoom < 1) {
          val width = canvas.width.toFloat()
          val height = canvas.height.toFloat()
          // Ease in-out, so it comes to rest before the zoom starts from rest.
          val contracted = 1 + (contractScale - 1) * easeInOut(contract)
          // Log-space zoom under a power ease-in: the size grows exponentially
          // and keeps accelerating, rather than jumping to full size in a frame
          // or two.
          val cover = painter.coverScale(width, height)
          val scale = contracted * (cover / contracted).pow(zoom.pow(zoomExponent))
          painter.draw(
            canvas,
            width,
            height,
            scale.toFloat(),
            backdropColor,
            fillColor,
            // The hole is still small for the first half of the zoom.
            fillAlpha = (1 - (zoom - 0.5) / 0.45).coerceIn(0.0, 1.0).toFloat(),
            logotypeBottom,
            logotypeAlpha = (logotype * (1 - easeInOut((zoom * 2).coerceAtMost(1.0)))).toFloat(),
          )
        }
      } finally {
        surface.unlockCanvasAndPost(canvas)
      }
      return true
    }
  }

  private companion object {
    const val NANOS_PER_MS = 1_000_000.0
    const val LOGOTYPE_FADE_NANOS = 150 * NANOS_PER_MS

    fun easeInOut(t: Double) = 0.5 - 0.5 * cos(PI * t)
  }
}
