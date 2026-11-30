# react-native-pager-view+9.0.11.patch

Carries three iOS changes. Drop each one once a release
contains it.

These upstream PRs were carried here until they shipped:
- #1182 (nested horizontal ScrollViews inside a page) and #1183 (cancel the JS
  touch when the pager starts dragging), in 9.0.9.
- #1195 (iOS: yield to the navigation back gesture on the first page), in
  9.0.10.
- #1194 (keep the pager's Compose state out of the host's saved state), in
  9.0.11.

## iOS: keep the top scroll edge effect on horizontal pagers

Reverts the horizontal half of upstream PR
https://github.com/callstack/react-native-pager-view/pull/1178 (fixing
https://github.com/callstack/react-native-pager-view/issues/1177, released in
9.0.9). That PR hides the introspected collection view's `topEdgeEffect` on
every pager on iOS 26, with no way to opt out. The patch restores the 9.0.8
behaviour: all four edge effects are hidden only on vertical pagers, which
rotate the scroll view and would show the effects sideways.

On iOS 26 the Home tab sets `scrollEdgeEffects: {top: 'soft'}` with a
transparent native header (`HomeTabNavigator` in `src/Navigation.tsx`).
react-native-screens applies that to the first scroll view down the screen's
first-subview chain, which on Home is the pager's collection view. The pager
hides the effect in its own introspection callback, which runs at least as late
as the screen attaching, so the soft blur behind the Home header disappeared.

This can't be fixed from JS. react-native-screens re-applies the option only
when the screen attaches or the prop changes, and RN views do not trigger
UIKit's edge effect. Drop this part if upstream adds a prop to keep the top
edge effect.

## iOS: detach the hosting controller when the pager leaves the window

Backport of the `didMoveToWindow` hunk of upstream PR
https://github.com/callstack/react-native-pager-view/pull/1204 (released in
10.0.0). Drop it when we upgrade to 10.x.

In 9.0.11 the pager's `UIHostingController` is added as a child of
`reactViewController()` and never removed, only re-parented. The lightbox
pager sits outside the navigation stack, so after the first lightbox open the
root view controller keeps a leaked hosting controller as its last child.

That matters because react-native-screens' status bar swizzle only delegates to
its own view controllers when one is the root's *last* child. The leak changed
which view controller UIKit asked for the status bar style for the rest of the
session (it made the JS status bar start working, and would make RNS screen
status bar options stop working). With the detach, the root's children no
longer depend on whether the lightbox has been opened.

## iOS: attach and detach the hosting controller on the next main queue turn

Fixes `NSGenericException: Collection <__NSArrayM> was mutated while being
enumerated` in `-[UIViewController
_recursiveUpdateContentOverlayInsetsFromParentIfNecessary]` (Sentry APP-T48W,
Linear APP-4090). It crashed when the lightbox showed or hid the status bar on
iPads and Touch ID iPhones, where that changes the top safe area.

Showing or hiding the status bar makes UIKit walk the view controller tree to
update safe area insets, enumerating each controller's `children`. In that
walk, `RNSScreenView safeAreaInsetsDidChange` makes react-native-screens'
`SafeAreaView` (native-stack renders one on iOS 26+) send an
`unstable_Immediate` state update. That commits and mounts the latest React
revision synchronously, inside the walk. If the revision mounts a new pager (the
lightbox remounts its pager, e.g. after a rotation), `PagerViewProvider` calls
`addChild` on the root view controller while UIKit is enumerating its
`children`. Confirmed with lldb: one unbroken stack from
`RCTStatusBarAppearance` through the UIKit walk, `RNSSafeAreaViewComponentView
updateState`, `ShadowTree::commit(mountSynchronously=true)` and
`RCTMountingManager` to `PagerViewProvider.setupView()` →
`addChildViewController:`.

The patch keeps adding the hosting view to the provider immediately. Attaching
the hosting controller to its first view controller, and detaching it (including
the detach above, which used to be a synchronous `removeFromParent`), now run on
the next main queue turn, against whatever controller is right at that point.
A hosting controller without a parent passes UIKit's hierarchy check, so its
view renders in the meantime.

Moving it from one view controller to another stays synchronous. SwiftUI can
rebuild the page controller around a nested pager, and UIKit checks the hosting
controller's parent as soon as its view moves to a window, so a stale parent
would crash with `UIViewControllerHierarchyInconsistency`
(https://github.com/callstack/react-native-pager-view/issues/1098).

Upstream (pager-view 10.0.3 still does the containment synchronously):
- Repro: https://github.com/mozzius/pager-view-statusbar-crash-repro
- Issue: https://github.com/callstack/react-native-pager-view/issues/1267
- PR: https://github.com/callstack/react-native-pager-view/pull/1268 (same
  change against 10.0.3). Drop this part once a release contains it.

The hosting controller is held strongly by the deferred block, so a pager that
unmounts and deallocates before the block runs still detaches it.

Verified on iPad simulators, iOS 27.2:
- Repro: stock crashes within a few presses; patched survives ~600 remounts.
  Its nested-pager screen (outer page count changes, see #1098) passes, while a
  version that also deferred re-parenting crashed there.
- App: the lightbox repro sequence no longer crashes (iPad and iPhone SE); the
  Home feeds, profile and lightbox pagers work; and the pager hosting
  controllers end up `appeared` after tab switches, pushes and the lightbox,
  same as before the patch.
