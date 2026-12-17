import CoreText
import ExpoModulesCore
import UIKit

/*
 * Inter falls back to AppleColorEmoji, whose ascent and descent are much
 * larger than those of .AppleColorEmojiUI, the emoji font of the system font.
 * A line with an emoji then grows, or with a fixed lineHeight its baseline
 * moves up. Giving every font from +[UIFont fontWithName:size:] (how RN
 * resolves custom fonts) a cascade list with the system emoji font fixes this
 * without touching the fallback for other scripts.
 *
 * Upstream: https://github.com/expo/expo/pull/55730. Delete this once that
 * ships and set `ios.useSystemEmojiFallback` in the expo-font plugin instead.
 */
public class EmojiFallbackAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    _ = swizzleFontWithNameOnce
    return true
  }
}

private let cascadeList: [CTFontDescriptor] = {
  let emoji = "😀" as CFString
  let systemFont = UIFont.systemFont(ofSize: UIFont.systemFontSize)
  let emojiFont = CTFontCreateForString(
    systemFont as CTFont,
    emoji,
    CFRange(location: 0, length: CFStringGetLength(emoji))
  )
  return [CTFontCopyFontDescriptor(emojiFont)]
}()

/*
 * RN doesn't cache custom fonts and calls fontWithName:size: for every face of
 * the family on each lookup. Never invalidated, because our fonts are embedded
 * at build time and never re-registered.
 */
private let cache = NSCache<NSString, UIFont>()

private let swizzleFontWithNameOnce: Void = {
  guard
    let original = class_getClassMethod(UIFont.self, NSSelectorFromString("fontWithName:size:")),
    let replacement = class_getClassMethod(UIFont.self, #selector(UIFont._bsky_font(withName:size:)))
  else {
    return
  }
  method_exchangeImplementations(original, replacement)
}()

extension UIFont {
  @objc
  static dynamic func _bsky_font(withName fontName: String, size fontSize: CGFloat) -> UIFont? {
    let key = "\(fontName)|\(fontSize)" as NSString
    if let font = cache.object(forKey: key) {
      return font
    }
    // Calls the original implementation, because the implementations are exchanged.
    guard let font = UIFont._bsky_font(withName: fontName, size: fontSize) else {
      return nil
    }
    var result = font
    if font.fontDescriptor.fontAttributes[.cascadeList] == nil {
      let descriptor = font.fontDescriptor.addingAttributes([.cascadeList: cascadeList])
      result = UIFont(descriptor: descriptor, size: font.pointSize)
    }
    cache.setObject(result, forKey: key)
    return result
  }
}
