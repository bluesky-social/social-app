import ExpoModulesCore

public class ExpoBlueskySplashMaskModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoBlueskySplashMask")

    View(SplashMaskView.self) {
      Events("onImageLoad", "onAnimationStart", "onAnimationEnd")

      Prop("source") { (view: SplashMaskView, source: String) in
        view.setSource(source)
      }

      Prop("backdropColor") { (view: SplashMaskView, color: UIColor) in
        view.backdropColor = color
      }

      Prop("fillColor") { (view: SplashMaskView, color: UIColor) in
        view.fillColor = color
      }

      Prop("logoOffsetY") { (view: SplashMaskView, offset: Double) in
        view.logoOffsetY = offset
      }

      Prop("introDuration") { (view: SplashMaskView, duration: Double) in
        view.introDuration = duration
      }

      Prop("contractDuration") { (view: SplashMaskView, duration: Double) in
        view.contractDuration = duration
      }

      Prop("contractScale") { (view: SplashMaskView, scale: Double) in
        // The zoom divides by it.
        view.contractScale = scale.isFinite && scale > 0 ? scale : 1
      }

      Prop("zoomDuration") { (view: SplashMaskView, duration: Double) in
        view.zoomDuration = duration
      }

      Prop("zoomExponent") { (view: SplashMaskView, exponent: Double) in
        view.zoomExponent = exponent
      }

      Prop("playing") { (view: SplashMaskView, playing: Bool) in
        view.playing = playing
      }

      OnViewDidUpdateProps { (view: SplashMaskView) in
        view.playIfReady()
      }
    }
  }
}
