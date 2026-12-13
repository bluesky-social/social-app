## ReactScrollView.kt Patch - Taps stop working after stopping a fling outside the content on Android

The Android scroll views (`ReactScrollView`, `ReactHorizontalScrollView` and
`ReactNestedScrollView`) send `onMomentumScrollEnd` when a touch that isn't a
drag cancels their pending post-fling runnable, if they had already sent
`onMomentumScrollBegin`. They also run the scroll-ended and FPS listener
cleanup the runnable would have done. A touch that catches the fling inside the
content is intercepted and starts a drag first (`onScrollBeginDrag`), and the
drag sends its own begin/end pair, so nothing changes there. Ending momentum
mid-drag would make `MainScrollProvider` snap the header and stop it following
the finger.

Without it, every tap inside the list can be swallowed until the user drags
it again:

1. A fling makes the scroll view emit `onMomentumScrollBegin` and post a
   runnable that emits `onMomentumScrollEnd` once scrolling settles.
2. A touch lands on the scroll view outside its content view, e.g. in the
   side margins next to the centred feed column on a tablet.
   `NestedScrollView.onInterceptTouchEvent` doesn't intercept a touch outside
   the content view, and there is no child to take it, so `ACTION_DOWN` goes
   straight to `onTouchEvent`.
3. `onTouchEvent` calls `cancelPostTouchScrolling()` on `ACTION_DOWN`, which
   removes the runnable. `NestedScrollView` then stops the fling itself.
4. `dragging` was never set (that only happens on intercept), so neither the
   `ACTION_UP` nor the `ACTION_CANCEL` path sends a new begin/end pair, and
   `onMomentumScrollEnd` never arrives.
5. JS `ScrollView._isAnimating()` compares the last momentum begin and end
   times, so it stays `true`, and `_handleStartShouldSetResponderCapture`
   captures every touch start. No Pressable in the list can become the
   responder until a vertical drag inside the content sends a new pair.

Reproduced on a Pixel Tablet emulator (landscape) with adb input: a fling,
then a tap in the margin beside the Home feed column 0.4s later, left 3/3
runs stuck. The same tap inside the column never did. This is the case that
https://github.com/react/react-native/pull/59286 (backported in
`pr-59286-0f17f27010.patch`) doesn't cover, and phones don't hit it because
the feed fills their width.

Fixed upstream in
https://github.com/react/react-native/commit/843ba9889bb451d3ae2df57f7d8364df698598d6
(merged December 13, 2026), which isn't in a release yet. The patch matches
that commit.

- Reproducer: https://github.com/mozzius/scrollview-margin-tap-repro (a
  phone-sized centred column, stuck 15/15 on a Pixel 9 emulator)
- Issue: https://github.com/react/react-native/issues/60821
- Upstream PR: https://github.com/react/react-native/pull/60822
- Related older report: https://github.com/react/react-native/issues/26046

**TODO: Remove this once a React Native release includes https://github.com/react/react-native/pull/60822.**
