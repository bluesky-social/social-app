# react-native-nano-icons+1.1.0.patch

Turns off the library's inline baseline correction on iOS
(`ios/NanoIconInlineBaseline.mm`).

React Native 0.82+ places a view nested in a `Text` below the baseline on iOS.
nano-icons works around that for its own icons: it lays the paragraph out
again with TextKit, matches the icon to an inline view by x position (within
1.5pt), and shifts the glyph so the icon's bottom sits on the baseline.

Our react-native patch (`patches/react-native/inline-view-baseline.patch`)
fixes the placement itself, for every inline view rather than only nano
glyphs, so this correction is redundant. It also gets in the way: it measures
the icon's on-screen frame, so it undoes deliberate offsets such as
`ProfileBadges`' inline nudge, but only for icons that happen to start where
the inline view does.

Drop this together with the react-native patch, once React Native places
inline views on the baseline (and nano-icons' version check accounts for it):
https://github.com/react/react-native/issues/59549,
https://github.com/react/react-native/pull/59551.

## Package.swift

Also adds a `Package.swift` (plus the `react-native-spm-prefix.h` it includes) so nano-icons can be autolinked with Swift Package
Manager, which SDK 59 prebuilds iOS with. It was generated with
`node node_modules/react-native/scripts/setup-apple-spm.js scaffold` from the
podspec, with one edit: the scaffold leaves out the podspec's second source
glob, `common/cpp/**`, so the custom `NanoIconProps` and
`NanoIconViewShadowNode` sources are added by hand. Without them the app fails
to link (`NanoIconProps::setProp`, `NanoIconViewComponentName`). Its relative paths point into
`ios/build/generated/autolinking` and depend on the React Native version, so
re-scaffold it on each React Native upgrade.

Drop that part once nano-icons ships its own `Package.swift`.
