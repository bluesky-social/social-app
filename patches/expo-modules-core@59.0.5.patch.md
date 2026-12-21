## expo-modules-core Patch

### iOS: don't enumerate every installed font at launch

`ConstantsProvider.constants()` (the source of `expo-constants`) builds a
`systemFonts` list by calling `UIFont.familyNames` and
`UIFont.fontNames(forFamilyName:)` for every family. That makes CoreText load
every installed font, synchronously on the main thread, while the JS thread
waits for the constants during startup.

Nothing in the app reads `Constants.systemFonts`, so the patch returns an empty
list instead.

With Inter registered as TTF on iOS this costs ~15 ms of main thread at launch
on an iPhone 14 Pro. With the WOFF2 fonts it was ~230 ms, because the
enumeration also decompressed them; skipping it then only moved that cost to
the JS thread's first text measurement.

In SDK 59 the file moved from `ios/Utilities/` to
`ios/ExpoModulesCore/Utilities/ConstantsProvider.swift`. 59.0.5 added
`constant(forKey:)` (https://github.com/expo/expo/pull/55708), so expo-insights,
expo-observe and expo-task-manager no longer build the list, but `constants()`
still does, and expo-constants calls it.

SDK 59 ships prebuilt iOS XCFrameworks in `prebuilds/`, but they are only used
with `EXPO_USE_PRECOMPILED_MODULES=1` / `ios.usePrecompiledModules`, which we
don't set, so the Swift hunk takes effect. Enabling precompiled modules would
need `expo-modules-core` built from source.

**TODO: Remove when Expo computes `systemFonts` lazily.**
