package expo.modules.blueskyswissarmy.splashmask

import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import androidx.core.graphics.PathParser
import kotlin.math.max

/**
 * Draws a solid backdrop with a butterfly-shaped hole in it, over a fill. Not
 * thread-safe: each thread that draws needs its own.
 */
class SplashPainter(
  density: Float,
) {
  private val unit = LOGO_WIDTH_DP * density / VIEWBOX_WIDTH
  private val butterfly: Path = PathParser.createPathFromPathData(LOGO_PATH)
  private val backdrop = Path()
  private val matrix = Matrix()
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)

  fun draw(
    canvas: Canvas,
    width: Float,
    height: Float,
    scale: Float,
    backdropColor: Int,
    fillColor: Int,
    fillAlpha: Float,
  ) {
    if (fillAlpha > 0f) {
      paint.color = fillColor
      paint.alpha = (fillAlpha * 255).toInt()
      canvas.drawRect(0f, 0f, width, height, paint)
    }

    matrix.setTranslate(-PIVOT_X, -PIVOT_Y)
    matrix.postScale(unit * scale, unit * scale)
    matrix.postTranslate(width / 2, pivotY(height))
    backdrop.rewind()
    backdrop.fillType = Path.FillType.EVEN_ODD
    backdrop.addRect(0f, 0f, width, height, Path.Direction.CW)
    backdrop.addPath(butterfly, matrix)
    paint.color = backdropColor
    canvas.drawPath(backdrop, paint)
  }

  /**
   * Smallest scale at which the butterfly covers the view. From the pivot, the
   * gap between the top wings is 6.7 viewBox units up, the gap between the
   * bottom wings 9 units down, and the notches between upper and lower wings 11
   * units to each side.
   */
  fun coverScale(
    width: Float,
    height: Float,
  ): Float {
    val pivotY = pivotY(height)
    val needed =
      max(
        pivotY / (6.7f * unit),
        max((height - pivotY) / (9f * unit), width / 2 / (11f * unit)),
      )
    return needed * 1.1f
  }

  /**
   * The system splash centres the logo's bounds, which sit above the pivot.
   */
  private fun pivotY(height: Float) = height / 2 + (PIVOT_Y - LOGO_CENTER_Y) * unit

  private companion object {
    /**
     * Must match `imageWidth` in the `expo-splash-screen` config, so that the
     * butterfly doesn't jump when the system splash goes away.
     */
    const val LOGO_WIDTH_DP = 102f

    const val VIEWBOX_WIDTH = 64f
    const val LOGO_CENTER_Y = 28f

    /**
     * Where the wings meet. The logo has to grow from inside its outline to be
     * able to cover the view.
     */
    const val PIVOT_X = 32f
    const val PIVOT_Y = 33f

    const val LOGO_PATH =
      "M13.873 3.77C21.21 9.243 29.103 20.342 32 26.3v15.732c0-.335-.13.043-.41.858-1.512 4.414-7.418 21.642-20.923 7.87-7.111-7.252-3.819-14.503 9.125-16.692-7.405 1.252-15.73-.817-18.014-8.93C1.12 22.804 0 8.431 0 6.488 0-3.237 8.579-.18 13.873 3.77ZM50.127 3.77C42.79 9.243 34.897 20.342 32 26.3v15.732c0-.335.13.043.41.858 1.512 4.414 7.418 21.642 20.923 7.87 7.111-7.252 3.819-14.503-9.125-16.692 7.405 1.252 15.73-.817 18.014-8.93C62.88 22.804 64 8.431 64 6.488 64-3.237 55.422-.18 50.127 3.77Z"
  }
}
