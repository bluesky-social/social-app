import ExpoModulesCore

public class ExpoBlueskySplashMaskModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoBlueskySplashMask")

    View(SplashMaskView.self) {
      Events("onImageLoad")

      Prop("source") { (view: SplashMaskView, source: String) in
        view.setSource(source)
      }

      Prop("backdropColor") { (view: SplashMaskView, color: UIColor) in
        view.backdropColor = color
      }

      Prop("logoOffsetY") { (view: SplashMaskView, offset: Double) in
        view.logoOffsetY = offset
      }

      Prop("introDuration") { (view: SplashMaskView, duration: Double) in
        view.introDuration = duration
      }

      Prop("zoomDuration") { (view: SplashMaskView, duration: Double) in
        view.zoomDuration = duration
      }

      Prop("playing") { (view: SplashMaskView, playing: Bool) in
        view.playing = playing
      }
    }
  }
}
