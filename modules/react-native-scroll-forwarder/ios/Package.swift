// swift-tools-version: 6.0

// Swift Package Manager manifest for React Native's SPM autolinking
// (`npx react-native spm`). CocoaPods keeps using ScrollForwarder.podspec.
//
// The autolinker references this package through a symlink at
// <app>/ios/build/generated/autolinking/libs/ScrollForwarder (named after the
// podspec, which is also the product name it depends on), and SwiftPM resolves
// the relative `.package(path:)` entries below against that symlink, so they
// point at the app's prebuilt React Native and codegen packages. The codegen
// output for ScrollForwarderViewSpec is compiled by the app's
// React-GeneratedCode package and reaches us through ReactAppHeaders.

import PackageDescription

let package = Package(
    name: "ScrollForwarder",
    platforms: [.iOS("15.1")],
    products: [
        .library(name: "ScrollForwarder", targets: ["ScrollForwarder"]),
    ],
    dependencies: [
        .package(name: "ReactNative", path: "../../../../xcframeworks"),
        .package(name: "React-GeneratedCode", path: "../../../ios"),
    ],
    targets: [
        .target(
            name: "ScrollForwarder",
            dependencies: [
                .product(name: "ReactHeaders", package: "ReactNative"),
                .product(name: "ReactNativeHeaders", package: "ReactNative"),
                .product(name: "ReactNativeDependenciesHeaders", package: "ReactNative"),
                .product(name: "ReactAppHeaders", package: "React-GeneratedCode"),
            ],
            path: ".",
            sources: ["BskyRefreshControl.mm", "BskyRefreshSpinner.mm", "ScrollForwarderView.mm"],
            publicHeadersPath: ".",
            cxxSettings: [
                // Must match the prebuilt React.framework's config-gated C++
                // ABI, otherwise the Release link fails on
                // DebugStringConvertible's vtable.
                .define("DEBUG", .when(configuration: .debug)),
                .define("NDEBUG", .when(configuration: .release)),
            ],
            linkerSettings: [
                .linkedFramework("UIKit"),
            ]
        ),
    ],
    cxxLanguageStandard: .cxx20
)
