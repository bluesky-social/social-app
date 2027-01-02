## expo-blur Patch

### iOS: make the blur animation when the view draws

`BlurView` sets its intensity with a paused `UIViewPropertyAnimator` that
animates to the full effect. Without that animation the view shows the full
effect, whatever its intensity.

SDK 59 moved making the animator from `draw(_:)` to `layoutSubviews()`
([expo#52291](https://github.com/expo/expo/pull/52291)), which loses the
animation in three cases:

- A navigation push lays out the new screen with UIView animations disabled, so
  the animation is never added.
- UIKit removes the animation when the view leaves the window, for example under
  a pushed screen. Nothing makes it again when the view returns.
- The same happens when the app goes to the background and returns.

The profile banner's overscroll blur (`GrowableBanner`) rests at intensity 0, so
it covered the banner with a full blur until a pull to refresh.

The patch makes the animator on every `draw(_:)` again, as SDK 58 did. That runs
after the push has enabled animations. UIKit also draws the view again when it
returns to the window or the app returns to the foreground. That isn't a
documented guarantee, but it held in testing on iOS 27.3. `layoutSubviews()` now
only requests the draw, which keeps the upstream fix for views that mount at 0x0.

**TODO: Remove when expo-blur makes the animation again in these cases.**
