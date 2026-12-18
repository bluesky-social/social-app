import CoreText
import ExpoModulesCore
import UIKit

/*
 * Inter falls back to AppleColorEmoji, whose ascent and descent are much
 * larger than those of .AppleColorEmojiUI, the emoji font of the system font.
 * A line with an emoji then grows, or with a fixed lineHeight its baseline
 * moves up. Every font from +[UIFont fontWithName:size:] (how RN resolves
 * custom fonts) gets a cascade list that puts the system emoji font where the
 * default fallback list has AppleColorEmoji. The fonts before it stay, so
 * symbols like U+2665 (heart suit) keep their text glyphs. The default list
 * also prefers the emoji font for emoji-presentation characters like U+2615
 * (hot beverage) even when an earlier font has them, which a cascade list
 * doesn't, so the list starts with the emoji font limited to those characters.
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

private let systemEmojiFont: CTFontDescriptor = {
  let emoji = "😀" as CFString
  let systemFont = UIFont.systemFont(ofSize: UIFont.systemFontSize)
  let emojiFont = CTFontCreateForString(
    systemFont as CTFont,
    emoji,
    CFRange(location: 0, length: CFStringGetLength(emoji))
  )
  return CTFontCopyFontDescriptor(emojiFont)
}()

private let systemEmojiFontForEmojiPresentation: CTFontDescriptor = {
  var characters = CharacterSet()
  for value in 0...0x1FFFF {
    if let scalar = Unicode.Scalar(value), scalar.properties.isEmojiPresentation {
      characters.insert(scalar)
    }
  }
  return CTFontDescriptorCreateCopyWithAttributes(
    systemEmojiFont,
    [kCTFontCharacterSetAttribute: characters as NSCharacterSet] as CFDictionary
  )
}()

/*
 * The fonts after AppleColorEmoji are left out: their order depends on the
 * language, and CoreText still examines them after the cascade list.
 */
private func cascadeList(for font: UIFont) -> [CTFontDescriptor]? {
  let languages = Locale.preferredLanguages as CFArray
  guard
    let defaults = CTFontCopyDefaultCascadeListForLanguages(font as CTFont, languages) as? [CTFontDescriptor],
    let emojiIndex = defaults.firstIndex(where: {
      CTFontDescriptorCopyAttribute($0, kCTFontNameAttribute) as? String == "AppleColorEmoji"
    })
  else {
    return nil
  }
  return [systemEmojiFontForEmojiPresentation] + defaults[..<emojiIndex] + [systemEmojiFont]
}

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
    if font.fontDescriptor.fontAttributes[.cascadeList] == nil,
      let cascadeList = cascadeList(for: font)
    {
      let descriptor = font.fontDescriptor.addingAttributes([.cascadeList: cascadeList])
      result = UIFont(descriptor: descriptor, size: font.pointSize)
    }
    cache.setObject(result, forKey: key)
    return result
  }
}
