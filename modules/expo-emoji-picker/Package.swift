// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink at
// `<app>/ios/build/generated/autolinking/expo/direct/@bsky.app/expo-emoji-picker`,
// so `../../ExpoModulesCoreHeaders` resolves against that symlink, not this directory.
let package = Package(
  name: "expo-emoji-picker",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "EmojiPickerModule", targets: ["EmojiPickerModule"])
  ],
  dependencies: [
    .package(path: "../../ExpoModulesCoreHeaders"),
    .package(
      url: "https://github.com/bluesky-social/MCEmojiPicker.git",
      revision: "a040fb8f4973dcffac8974d7c60ac9d22f55cf58"
    )
  ],
  targets: [
    .target(
      name: "EmojiPickerModule",
      dependencies: [
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
        .product(name: "MCEmojiPicker", package: "MCEmojiPicker")
      ],
      path: "ios",
      exclude: ["EmojiPickerModule.podspec"]
    )
  ],
  swiftLanguageModes: [.v5]
)
