// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink at
// `<app>/ios/build/generated/autolinking/expo/direct/@bsky.app/expo-bluesky-swiss-army`,
// so relative paths resolve against that symlink, not this directory.
//
// The generated manifest Expo writes for a module without one leaves out
// podspec dependencies on other Expo modules, so `import ExpoNotifications`
// fails. expo-notifications has no prebuilt headers package, so this depends
// on its source package, which the plugin links next to this one.
let package = Package(
  name: "expo-bluesky-swiss-army",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "ExpoBlueskySwissArmy", targets: ["ExpoBlueskySwissArmy"])
  ],
  dependencies: [
    .package(path: "../../ExpoModulesCoreHeaders"),
    .package(path: "../../expo-notifications")
  ],
  targets: [
    .target(
      name: "ExpoBlueskySwissArmy",
      dependencies: [
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
        .product(name: "ExpoNotifications", package: "expo-notifications")
      ],
      path: "ios",
      exclude: ["ExpoBlueskySwissArmy.podspec"]
    )
  ],
  swiftLanguageModes: [.v5]
)
