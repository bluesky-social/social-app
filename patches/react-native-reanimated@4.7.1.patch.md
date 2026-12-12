# react-native-reanimated+4.7.1.patch

## Android: do not crash when worklets run during the teardown of the React host

Backports https://github.com/software-mansion/react-native-reanimated/pull/10858.

Fixes an abort that happens when the React host is torn down (a reload, for
example an `expo-updates` restart) while worklets still run on the UI thread:

```
JNI DETECTED ERROR IN APPLICATION: obj == null
  _JNIEnv::CallLongMethod(_jobject*, _jmethodID*, ...)
  reanimated::NativeProxy::getAnimationTimestamp()
  ...
  worklets::UIScheduler::triggerUI()
  com.swmansion.worklets.AndroidUIScheduler.mUIThreadRunnable
```

`NativeProxy::invalidateCpp()` reset `javaPart_`, but the functions returned by
`bindThis` captured a raw `this` and called JNI on `javaPart_` without checking
it. Some of them are globals of the UI runtime (`_getAnimationTimestamp`,
`_setGestureState`). Worklets owns that runtime, so they outlive the
invalidation.

React Native invalidates TurboModules on a background thread, in the order in
which they were first requested. When `ReanimatedModule` goes before
`WorkletsModule`, the UI scheduler of Worklets is still active, and the first
worklet that starts an animation aborts the app. Since Worklets 0.13
`WorkletsModule` is normally requested first, which hides the bug, but nothing
guarantees the order.

The patch touches `android/src/main/cpp/reanimated/android/NativeProxy.{h,cpp}`:

- `bindThis` captures `weak_from_this()` and returns a default value once the
  Java part is released.
- `invalidateCpp()` drops a new `strongThis_` reference instead of resetting
  `javaPart_`. `javaPart_` is released when the last reference goes, so a bound
  call that runs on another thread during the invalidation still has a valid
  Java part.
- The one-off `javaPart_` check in `maybeFlushUIUpdatesQueue` is gone, because
  `bindThis` covers it now.

The changelog fragment from the PR is left out, because it is not part of the
published package.

Remove once we upgrade to a Reanimated release that includes the PR.

## Web: honor `LayoutAnimationConfig` `skipExiting`

Backports https://github.com/software-mansion/react-native-reanimated/pull/11808.
Repro: https://github.com/mozzius/reanimated-web-skip-exiting-repro

On web, `skipExiting` did nothing: `setShouldAnimateExitingForTag` is a no-op
there, so children still ran their exiting animations when the config
unmounted. Each one clones its element into its `offsetParent` and reads layout
during unmount. In the feed, the suggested follows interstitial wraps its cards
in `<LayoutAnimationConfig skipExiting>`, and the web list virtualizer unmounts
it while scrolling, which made the feed jump (APP-4203).

The fix passes a `SkipExitingContext` down from the config. The config unmounts
before its descendants, so an animated component checks the context in its own
`componentWillUnmount` and skips the exiting animation.

The patch touches both `src/` and `lib/module/`, because Metro web resolves the
compiled `lib/module` through the `module` field, while Jest and native use
`src`:

- `component/LayoutAnimationConfig`
- `createAnimatedComponent/AnimatedComponent`

The changelog fragment and the tests from the PR are left out, because they
are not part of the published package.

Remove once we upgrade to a Reanimated release that includes the PR.
