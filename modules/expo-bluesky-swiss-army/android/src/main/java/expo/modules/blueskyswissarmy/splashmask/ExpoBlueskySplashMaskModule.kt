package expo.modules.blueskyswissarmy.splashmask

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ExpoBlueskySplashMaskModule : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("ExpoBlueskySplashMask")

      View(SplashMaskView::class) {
        Events("onAnimationStart", "onAnimationEnd")

        Prop("backdropColor") { view: SplashMaskView, color: Int ->
          view.backdropColor = color
        }

        Prop("fillColor") { view: SplashMaskView, color: Int ->
          view.fillColor = color
        }

        Prop("contractDuration") { view: SplashMaskView, duration: Double ->
          view.contractDuration = duration
        }

        Prop("contractScale") { view: SplashMaskView, scale: Double ->
          // The zoom divides by it.
          view.contractScale = if (scale.isFinite() && scale > 0) scale else 1.0
        }

        Prop("zoomDuration") { view: SplashMaskView, duration: Double ->
          view.zoomDuration = duration
        }

        Prop("zoomExponent") { view: SplashMaskView, exponent: Double ->
          view.zoomExponent = exponent
        }

        Prop("logotypeBottom") { view: SplashMaskView, bottom: Float ->
          view.logotypeBottom = bottom
        }

        Prop("playing") { view: SplashMaskView, playing: Boolean ->
          view.playing = playing
        }

        OnViewDidUpdateProps { view: SplashMaskView ->
          view.onPropsUpdated()
        }
      }
    }
}
