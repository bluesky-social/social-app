import ExpoModulesCore
import UIKit

/// Draws the splash image with a butterfly-shaped hole in it, over a solid
/// fill. On `playing` it fades and grows the hole in (showing the fill as a
/// butterfly), contracts it a little, then zooms it until it uncovers the whole
/// view while the fill fades out to reveal whatever is rendered underneath. Everything runs on one
/// Core Animation timeline, so it keeps going while the JS and UI threads are
/// busy mounting the app.
///
/// The mask lives on a sublayer this view owns: React Native resets
/// `layer.mask` on the view's own layer whenever it updates props.
class SplashMaskView: ExpoView {
  private let onImageLoad = EventDispatcher()
  private let onAnimationStart = EventDispatcher()
  private let onAnimationEnd = EventDispatcher()

  private let fillLayer = CALayer()
  private let imageLayer = CALayer()
  private let maskContainer = CALayer()
  private let holeLayer = CAShapeLayer()
  private let plugLayer = CAShapeLayer()

  private var source: String?
  private var isImageLoaded = false
  private var didPlay = false

  var backdropColor: UIColor = .clear {
    didSet {
      imageLayer.backgroundColor = backdropColor.cgColor
    }
  }
  var fillColor: UIColor = .white {
    didSet {
      fillLayer.backgroundColor = fillColor.cgColor
    }
  }
  var logoOffsetY: Double = 0 {
    didSet {
      setNeedsLayout()
    }
  }
  var introDuration: Double = 200
  var contractDuration: Double = 0
  var contractScale: Double = 1
  var zoomDuration: Double = 300
  var zoomExponent: Double = 2
  /// Read in `playIfReady`, which the module calls once all props of an update
  /// are set, so the animation never starts with half-applied durations.
  var playing = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)

    accessibilityIgnoresInvertColors = true

    imageLayer.contentsGravity = .resizeAspectFill
    imageLayer.masksToBounds = true

    let butterfly = SplashMaskView.makeButterflyPath()
    let hole = UIBezierPath(
      rect: CGRect(x: -10_000, y: -10_000, width: 20_000, height: 20_000))
    hole.append(butterfly)
    holeLayer.path = hole.cgPath
    holeLayer.fillRule = .evenOdd
    holeLayer.fillColor = UIColor.black.cgColor

    // The stroke overlaps the hole's antialiased edge, which would otherwise
    // show a faint outline of the butterfly before the intro.
    plugLayer.path = butterfly.cgPath
    plugLayer.fillColor = UIColor.black.cgColor
    plugLayer.strokeColor = UIColor.black.cgColor
    plugLayer.lineWidth = 2

    maskContainer.bounds = .zero
    maskContainer.addSublayer(holeLayer)
    maskContainer.addSublayer(plugLayer)
    maskContainer.transform = CATransform3DMakeScale(0.8, 0.8, 1)

    imageLayer.mask = maskContainer
    fillLayer.backgroundColor = fillColor.cgColor
    layer.addSublayer(fillLayer)
    layer.addSublayer(imageLayer)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    fillLayer.frame = bounds
    imageLayer.frame = bounds
    maskContainer.position = CGPoint(
      x: bounds.midX, y: bounds.midY + CGFloat(logoOffsetY))
    CATransaction.commit()
    playIfReady()
  }

  func setSource(_ newSource: String) {
    guard newSource != source else {
      return
    }
    source = newSource

    let url = URL(string: newSource)
    if url == nil || url!.isFileURL || url!.scheme == nil {
      let path = url?.isFileURL == true ? url!.path : newSource
      setImage(UIImage(contentsOfFile: path))
      return
    }

    // Only in development, where Metro serves assets over HTTP.
    URLSession.shared.dataTask(with: url!) { [weak self] data, _, _ in
      let image = data.flatMap { UIImage(data: $0) }
      DispatchQueue.main.async {
        guard let self, self.source == newSource else {
          return
        }
        self.setImage(image)
      }
    }.resume()
  }

  // Reports a failed load too, so the splash can't get stuck waiting on it.
  private func setImage(_ image: UIImage?) {
    imageLayer.contents = image?.cgImage
    if !isImageLoaded {
      isImageLoaded = true
      onImageLoad([:])
    }
    playIfReady()
  }

  func playIfReady() {
    guard playing, !didPlay, isImageLoaded, bounds.width > 0 else {
      return
    }
    didPlay = true

    let cover = coverScale()
    let intro = introDuration / 1000
    let contract = contractDuration / 1000
    let zoom = zoomDuration / 1000
    let zoomStart = intro + contract
    let total = zoomStart + zoom

    var scales: [CGFloat] = []
    var scaleTimes: [NSNumber] = []
    let introSteps = 12
    for i in 0...introSteps {
      let u = Double(i) / Double(introSteps)
      let eased = 1 - pow(1 - u, 3)
      scales.append(CGFloat(0.8 + 0.2 * eased))
      scaleTimes.append(NSNumber(value: u * intro / total))
    }
    // Ease in-out, so it comes to rest before the zoom starts from rest.
    let contractSteps = 12
    if contract > 0 {
      for i in 1...contractSteps {
        let u = Double(i) / Double(contractSteps)
        let eased = 0.5 - 0.5 * cos(Double.pi * u)
        scales.append(CGFloat(1 + (contractScale - 1) * eased))
        scaleTimes.append(NSNumber(value: (intro + u * contract) / total))
      }
    }
    let zoomFrom = contract > 0 ? contractScale : 1
    // Log-space zoom under a power ease-in: the size grows exponentially and
    // keeps accelerating, rather than jumping to full size in a frame or two.
    let zoomSteps = 40
    for i in 1...zoomSteps {
      let u = Double(i) / Double(zoomSteps)
      scales.append(
        CGFloat(zoomFrom * pow(cover / zoomFrom, pow(u, zoomExponent))))
      scaleTimes.append(NSNumber(value: (zoomStart + u * zoom) / total))
    }

    let scale = CAKeyframeAnimation(keyPath: "transform.scale")
    scale.values = scales
    scale.keyTimes = scaleTimes
    scale.duration = total
    scale.calculationMode = .linear

    let plugFade = CABasicAnimation(keyPath: "opacity")
    plugFade.fromValue = 1
    plugFade.toValue = 0
    plugFade.duration = intro
    plugFade.timingFunction = CAMediaTimingFunction(
      controlPoints: 0.33, 1, 0.68, 1)

    // The hole is still small for the first half of the zoom.
    let fillFade = CAKeyframeAnimation(keyPath: "opacity")
    // Linear key times must run from exactly 0 to 1, or they're ignored.
    fillFade.values = [1, 1, 0, 0]
    fillFade.keyTimes = [
      0,
      NSNumber(value: (zoomStart + zoom * 0.5) / total),
      NSNumber(value: (zoomStart + zoom * 0.95) / total),
      1,
    ]
    fillFade.duration = total

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    // Also runs if the animations are removed early, e.g. on backgrounding.
    CATransaction.setCompletionBlock { [weak self] in
      self?.onAnimationEnd([:])
    }
    maskContainer.transform = CATransform3DMakeScale(
      CGFloat(cover), CGFloat(cover), 1)
    plugLayer.opacity = 0
    fillLayer.opacity = 0
    maskContainer.add(scale, forKey: "zoom")
    plugLayer.add(plugFade, forKey: "fade")
    fillLayer.add(fillFade, forKey: "fade")
    CATransaction.commit()

    onAnimationStart([:])
  }

  /// Smallest scale at which the butterfly covers the view. From the logo's
  /// centre, the gap between the top wings is 6.7 viewBox units up, the gap
  /// between the bottom wings 9 units down, and the notches between upper and
  /// lower wings 11 units to each side.
  private func coverScale() -> Double {
    let unit = Double(SplashMaskView.logoWidth) / 64
    let centerY = Double(bounds.midY) + logoOffsetY
    let needed = max(
      centerY / (6.7 * unit),
      (Double(bounds.height) - centerY) / (9 * unit),
      Double(bounds.width) / 2 / (11 * unit)
    )
    return needed * 1.1
  }

  private static let logoWidth: CGFloat = 100

  private static let logoPath =
    "M13.873 3.77C21.21 9.243 29.103 20.342 32 26.3v15.732c0-.335-.13.043-.41.858-1.512 4.414-7.418 21.642-20.923 7.87-7.111-7.252-3.819-14.503 9.125-16.692-7.405 1.252-15.73-.817-18.014-8.93C1.12 22.804 0 8.431 0 6.488 0-3.237 8.579-.18 13.873 3.77ZM50.127 3.77C42.79 9.243 34.897 20.342 32 26.3v15.732c0-.335.13.043.41.858 1.512 4.414 7.418 21.642 20.923 7.87 7.111-7.252 3.819-14.503-9.125-16.692 7.405 1.252 15.73-.817 18.014-8.93C62.88 22.804 64 8.431 64 6.488 64-3.237 55.422-.18 50.127 3.77Z"

  /// The logo, 100pt wide, centred on (0, 0). Its viewBox is 64x66.
  private static func makeButterflyPath() -> UIBezierPath {
    let path = parseSVGPath(logoPath)
    let scale = logoWidth / 64
    path.apply(CGAffineTransform(scaleX: scale, y: scale).translatedBy(x: -32, y: -33))
    return path
  }

  /// Handles the commands the logo uses: M, C/c, V/v, L/l, H/h and Z.
  private static func parseSVGPath(_ d: String) -> UIBezierPath {
    var tokens: [String] = []
    let regex = try! NSRegularExpression(
      pattern: "[MmCcVvLlHhZz]|[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?")
    let ns = d as NSString
    for match in regex.matches(in: d, range: NSRange(location: 0, length: ns.length)) {
      tokens.append(ns.substring(with: match.range))
    }

    let path = UIBezierPath()
    var current = CGPoint.zero
    var start = CGPoint.zero
    var command: Character = "M"
    var i = 0

    func next() -> CGFloat {
      defer { i += 1 }
      return CGFloat(Double(tokens[i])!)
    }

    while i < tokens.count {
      if let c = tokens[i].first, c.isLetter {
        command = c
        i += 1
        if c == "Z" || c == "z" {
          path.close()
          current = start
          continue
        }
      }
      switch command {
      case "M":
        current = CGPoint(x: next(), y: next())
        start = current
        path.move(to: current)
        command = "L"
      case "L":
        current = CGPoint(x: next(), y: next())
        path.addLine(to: current)
      case "l":
        current = CGPoint(x: current.x + next(), y: current.y + next())
        path.addLine(to: current)
      case "H":
        current = CGPoint(x: next(), y: current.y)
        path.addLine(to: current)
      case "h":
        current = CGPoint(x: current.x + next(), y: current.y)
        path.addLine(to: current)
      case "V":
        current = CGPoint(x: current.x, y: next())
        path.addLine(to: current)
      case "v":
        current = CGPoint(x: current.x, y: current.y + next())
        path.addLine(to: current)
      case "C":
        let c1 = CGPoint(x: next(), y: next())
        let c2 = CGPoint(x: next(), y: next())
        current = CGPoint(x: next(), y: next())
        path.addCurve(to: current, controlPoint1: c1, controlPoint2: c2)
      case "c":
        let o = current
        let c1 = CGPoint(x: o.x + next(), y: o.y + next())
        let c2 = CGPoint(x: o.x + next(), y: o.y + next())
        current = CGPoint(x: o.x + next(), y: o.y + next())
        path.addCurve(to: current, controlPoint1: c1, controlPoint2: c2)
      default:
        i += 1
      }
    }
    return path
  }
}
