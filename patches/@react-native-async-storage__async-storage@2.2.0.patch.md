# @react-native-async-storage__async-storage@2.2.0.patch

Adds a `Package.swift` (plus the `react-native-spm-prefix.h` it includes) so the library can be autolinked with Swift Package
Manager. @react-native-async-storage/async-storage ships only a podspec, and SDK 59 prebuilds iOS with SwiftPM.

The manifest was generated with `node node_modules/react-native/scripts/setup-apple-spm.js scaffold`
from the podspec, with one edit: `-DFOLLY_CFG_NO_COROUTINES=1` added to the
C++ flags. The podspec passes `-DFOLLY_NO_CONFIG`, which skips
`folly/folly-config.h`, the header that turns folly's coroutines off. CocoaPods
adds this define to every module (`install_modules_dependencies`), but the
scaffold doesn't, so the TurboModule spec headers fail on
`folly/coro/Coroutine.h`. CocoaPods builds ignore the manifest.

It also adds `ios/module.modulemap`. `ios/` is the public headers folder and
holds `RNCAsyncStorage.h`, which SwiftPM treats as an umbrella header, and then
it refuses the leftover `RNCAsyncStorage.xcodeproj` folder next to it ("invalid
header layout"). With a custom module map SwiftPM skips that check. The map is
the one SwiftPM would have generated.

Its relative paths (`../../../../xcframeworks`, `../../../ios`) point into
`ios/build/generated/autolinking`, where React Native links the library from.
They depend on the React Native version and our app layout, so re-scaffold on
each React Native upgrade: delete the file from `node_modules`, run the
scaffold command, and regenerate this patch.

Drop once @react-native-async-storage/async-storage ships its own `Package.swift` (https://github.com/react-native-async-storage/async-storage).
