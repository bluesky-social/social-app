import UIKit
import AVKit

let IMAGE_EXTENSIONS: [String] = ["png", "jpg", "jpeg", "gif", "heic"]
let MOVIE_EXTENSIONS: [String] = ["mov", "mp4", "m4v"]
let MAX_IMAGES = 10
let queryValueAllowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")

enum URLType: String, CaseIterable {
  case image
  case movie
  case other
}

class ShareViewController: UIViewController {
  // This allows other forks to use this extension while also changing their
  // scheme.
  let appScheme = Bundle.main.object(forInfoDictionaryKey: "MainAppScheme") as? String ?? "bluesky"

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)

    guard let extensionItem = extensionContext?.inputItems.first as? NSExtensionItem,
          let attachments = extensionItem.attachments,
          let firstAttachment = extensionItem.attachments?.first
    else {
      self.completeRequest()
      return
    }

    Task {
      let textAttachments = self.extensionContext?.inputItems
        .compactMap { $0 as? NSExtensionItem }
        .flatMap { $0.attachments ?? [] } ?? []
      if firstAttachment.hasItemConformingToTypeIdentifier("public.text") {
        await self.handleText(items: textAttachments)
      } else if firstAttachment.hasItemConformingToTypeIdentifier("public.url") {
        await self.handleUrl(item: firstAttachment, textItems: textAttachments)
      } else if firstAttachment.hasItemConformingToTypeIdentifier("public.image") {
        await self.handleImages(items: attachments)
      } else if firstAttachment.hasItemConformingToTypeIdentifier("public.movie") {
        await self.handleVideos(items: attachments)
      } else {
        self.completeRequest()
      }
    }
  }

  private func handleText(items: [NSItemProvider]) async {
    var texts: [String] = []
    var urls: [String] = []

    for item in items {
      if item.hasItemConformingToTypeIdentifier("public.text"),
         let text = try? await item.loadItem(forTypeIdentifier: "public.text") as? String {
        texts.append(text)
      }
      if item.hasItemConformingToTypeIdentifier("public.url"),
         let url = try? await item.loadItem(forTypeIdentifier: "public.url") as? URL,
         !url.isFileURL {
        urls.append(url.absoluteString)
      }
    }

    guard !texts.isEmpty || !urls.isEmpty else {
      self.completeRequest()
      return
    }
    texts.removeAll(where: \.isEmpty)
    var text = texts.joined(separator: "\n")
    let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
    let matches = detector?.matches(in: text, range: NSRange(text.startIndex..., in: text)) ?? []
    var seenUrls = Set(matches.compactMap { $0.url?.absoluteString })
    for url in urls where seenUrls.insert(url).inserted {
      text += text.isEmpty ? url : " \(url)"
    }
    if let url = self.composeUrl(param: "text", value: text) {
      _ = self.openURL(url)
    }
    self.completeRequest()
  }

  private func handleUrl(item: NSItemProvider, textItems: [NSItemProvider]) async {
    if let data = try? await item.loadItem(forTypeIdentifier: "public.url") as? URL {
      switch data.type {
      case .image:
        await handleImages(items: [item])
        return
      case .movie:
        await handleVideos(items: [item])
        return
      case .other:
        if !data.isFileURL {
          await self.handleText(items: textItems)
          return
        }
        if let url = self.composeUrl(param: "text", value: data.absoluteString) {
          _ = self.openURL(url)
        }
      }
    }
    self.completeRequest()
  }

  private func handleImages(items: [NSItemProvider]) async {
    var imageUris: [String] = []

    for item in items.prefix(MAX_IMAGES) {
      if let imageUriInfo = await self.loadImage(item: item) {
        imageUris.append(imageUriInfo)
      }
    }

    // Skip images that failed to load instead of dropping the whole share
    if !imageUris.isEmpty,
       let url = self.composeUrl(param: "imageUris", value: imageUris.joined(separator: ",")) {
      _ = self.openURL(url)
    }

    self.completeRequest()
  }

  /// Loads one shared image and copies it into the app group container.
  /// The provider returns whatever representation the sharing app registered:
  /// a file URL (e.g. Photos), a UIImage, or raw Data (e.g. screenshots).
  private func loadImage(item: NSItemProvider) async -> String? {
    guard let loaded = try? await item.loadItem(forTypeIdentifier: "public.image") else {
      return nil
    }

    let image: UIImage?
    switch loaded {
    case let url as URL:
      // We need to duplicate this image, since we don't have access to the outgoing temp directory
      // We also will get the image dimensions here, since RN makes it difficult to get those dimensions for local files
      image = (try? Data(contentsOf: url)).flatMap { UIImage(data: $0) }
    case let uiImage as UIImage:
      image = uiImage
    case let data as Data:
      image = UIImage(data: data)
    default:
      image = nil
    }

    return self.saveImageWithInfo(image)
  }

  private func handleVideos(items: [NSItemProvider]) async {
    let firstItem = items.first

    if let dataUrl = try? await firstItem?.loadItem(forTypeIdentifier: "public.movie") as? URL {
      if let videoUriInfo = saveVideoWithInfo(dataUrl),
         let url = self.composeUrl(param: "videoUri", value: videoUriInfo) {
        _ = self.openURL(url)
      }
    }

    self.completeRequest()
  }

  private func saveImageWithInfo(_ image: UIImage?) -> String? {
    guard let image = image else {
      return nil
    }

    do {
      // Saving this file to the bundle group's directory lets us access it from
      // inside of the app. Otherwise, we wouldn't have access even though the
      // extension does.
      if let tempUrl = getTempUrl(ext: "jpeg"),
         let jpegData = image.jpegData(compressionQuality: 1) {
          try jpegData.write(to: tempUrl)
          return "\(tempUrl.absoluteString)|\(image.size.width)|\(image.size.height)"
      }
    } catch {}
    return nil
  }

  private func saveVideoWithInfo(_ dataUrl: URL) -> String? {
    let ext = String(dataUrl.lastPathComponent.split(separator: ".").last ?? "mp4")
    guard let tempUrl = getTempUrl(ext: ext) else {
      return nil
    }

    let data = try? Data(contentsOf: dataUrl)
    try? data?.write(to: tempUrl)

    guard let track = AVURLAsset(url: dataUrl).tracks(withMediaType: AVMediaType.video).first else {
      _ = try? FileManager().removeItem(at: tempUrl)
      return nil
    }

    let size = track.naturalSize.applying(track.preferredTransform)
    return "\(tempUrl.absoluteString)|\(size.width)|\(size.height)"
  }

  /// Builds `<scheme>://intent/compose?<param>=<value>`. The value is encoded
  /// with only RFC 3986 unreserved characters left as-is, because the app
  /// parses the link with `URLSearchParams`, which splits on `&`/`=` and reads
  /// `+` as a space.
  private func composeUrl(param: String, value: String) -> URL? {
    guard let encoded = value.addingPercentEncoding(withAllowedCharacters: queryValueAllowed) else {
      return nil
    }
    return URL(string: "\(self.appScheme)://intent/compose?\(param)=\(encoded)")
  }

  private func completeRequest() {
    self.extensionContext?.completeRequest(returningItems: nil)
  }

  private func getTempUrl(ext: String) -> URL? {
    if let dir = FileManager().containerURL(forSecurityApplicationGroupIdentifier: "group.app.bsky") {
      return URL(string: "\(dir.absoluteString)\(ProcessInfo.processInfo.globallyUniqueString).\(ext)")!
    }
    return nil
  }

  @objc func openURL(_ url: URL) -> Bool {
    var responder: UIResponder? = self
    while responder != nil {
      if let application = responder as? UIApplication {
        application.open(url)
        return true
      }
      responder = responder?.next
    }
    return false
  }
}

extension URL {
  var type: URLType {
    get {
      guard self.absoluteString.starts(with: "file://"),
            let ext = self.pathComponents.last?.split(separator: ".").last?.lowercased() else {
        return .other
      }

      if IMAGE_EXTENSIONS.contains(ext) {
        return .image
      } else if MOVIE_EXTENSIONS.contains(ext) {
        return .movie
      }
      return .other
    }
  }
}
