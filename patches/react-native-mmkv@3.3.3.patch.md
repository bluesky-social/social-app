# react-native-mmkv@3.3.3.patch

Adds a `Package.swift` (plus the `react-native-spm-prefix.h` it includes) so the library can be autolinked with Swift Package
Manager. react-native-mmkv ships only a podspec, and SDK 59 prebuilds iOS with SwiftPM.

The manifest was generated with `node node_modules/react-native/scripts/setup-apple-spm.js scaffold`
from the podspec, with two additions the scaffold missed from the podspec's
`pod_target_xcconfig` and `libraries`: the `FORCE_POSIX` define and linking
`libz`. Without `FORCE_POSIX`, MMKV's core takes its Apple code path, which
must be compiled without ARC, and SwiftPM compiles Objective-C++ with ARC.
CocoaPods builds ignore the manifest.

Its relative paths (`../../../../xcframeworks`, `../../../ios`) point into
`ios/build/generated/autolinking`, where React Native links the library from.
They depend on the React Native version and our app layout, so re-scaffold on
each React Native upgrade: delete the file from `node_modules`, run the
scaffold command, and regenerate this patch.

Drop once react-native-mmkv ships its own `Package.swift` (https://github.com/mrousavy/react-native-mmkv).
