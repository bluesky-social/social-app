## RCTScrollViewComponentView.mm Patch - Recycled ScrollView keeps a keyboard-sized scroll indicator inset on iOS

With `automaticallyAdjustKeyboardInsets`, `_keyboardWillChangeFrame:` writes
`verticalScrollIndicatorInsets` straight to the `UIScrollView`, outside
`_props`. If the ScrollView unmounts while the keyboard is up for an input
outside it, the keyboard-hide notification arrives after `prepareForRecycle`
has set `_automaticallyAdjustKeyboardInsets = NO`, so nothing undoes it. The
next ScrollView that gets that native view compares its `scrollIndicatorInsets`
prop against the previous owner's `_props`, sees no change, and keeps the stale
inset: its scroll indicator stops about a keyboard height above the bottom.

If the focused input is inside the ScrollView being removed, UIKit resigns it
while removing it from the window, before `prepareForRecycle`, so the handler
still clears the inset. That covers our dialogs; the bug needs the keyboard to
belong to something that stays mounted.

`prepareForRecycle` already resets `contentInset` (through
`RCTEnhancedScrollView.baseContentInset` since 0.89), `contentOffset` and
`zoomScale` from `_props`; the patch resets `scrollIndicatorInsets` the same
way. This replaced `scrollview-disable-recycling`, which turned ScrollView
recycling off entirely (social-app#8295) for stale state that React Native now
resets itself.

- Reproducer: https://github.com/mozzius/scrollview-indicator-inset-repro
- Issue: https://github.com/react/react-native/issues/60835
- Upstream PR: https://github.com/react/react-native/pull/60836

Merged upstream as react/react-native@ebec10ca01d (2026-12-14), after the
0.89 branch cut, so 0.89.1 doesn't include it.

**TODO: Remove this once a React Native release includes https://github.com/react/react-native/pull/60836.**
