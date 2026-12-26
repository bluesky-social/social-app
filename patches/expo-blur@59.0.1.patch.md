# expo-blur Patch

## iOS: apply the blur once the view is in a window

`BlurView` sets its intensity with a paused `UIViewPropertyAnimator` that animates
the blur effect. SDK 59 moved making that animator from `draw(_:)`, which only
runs on screen, to `layoutSubviews()`, which also runs before a view is in a
window. An animator made off screen loses its animation, so the view shows the
full effect whatever its intensity, until something makes a new animator.

The profile banner's overscroll blur (`GrowableBanner`) rests at intensity 0,
so it covered the banner with a full-strength dark blur until the first pull to
refresh.

The patch makes the animator only while the view is in a window, and makes it
again when the view moves back into one, because UIKit also removes the paused
animation when the view leaves its window.

**TODO: Remove when expo-blur stops making the animator off screen.**
