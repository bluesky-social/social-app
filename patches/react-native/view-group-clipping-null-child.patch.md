## ReactViewGroup.kt Patch - Fatal "Required value was null" during subview clipping on Android

Fixes the Sentry crashes `IllegalStateException: Required value was null` in
`ReactViewGroup.updateClippingToRect`, reached from
`ReactScrollView.onScrollChanged -> updateClippingRect` while scrolling with
`removeClippedSubviews` (APP-T20Q and APP-T2P4 throw from
`updateSubviewClipStatus`, APP-T2X4 and APP-T7BG from `isViewClipped`).

`updateClippingToRect` loops `for (i in 0..<allChildrenCount)`, and a Kotlin
range reads the count once. Clipping or unclipping a child runs other code
synchronously (detach/attach callbacks, the recursive `updateClippingRect` on a
clipping child). If that removes a child from the same view,
`removeFromArray` compacts `allChildren` and nulls its last slot, and the loop
reads it. The Java version re-read the count every iteration; the bound became
fixed in the Kotlin conversion
(https://github.com/react/react-native/pull/51767).

The patch stops the loop once `i` reaches the live `allChildrenCount`, before
processing a child and again before reading its clipped state. The previous
version of this patch only skipped null slots before `updateSubviewClipStatus`,
so it missed the `isViewClipped` crash, which kept showing up in builds that
had it.

- Upstream PR: https://github.com/react/react-native/pull/60832 (with
  Robolectric tests for both crash sites, which fail without the fix)
- No upstream issue; the PR stands alone.

**TODO: Remove this once a React Native release includes https://github.com/react/react-native/pull/60832.**
