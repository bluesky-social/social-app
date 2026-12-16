# @bsky.app/video@0.4.2.patch

Adds missing imports to `ios/Manager.swift` (`Foundation`, for `NSHashTable`)
and `ios/ViewManager.swift` (`UIKit`, for `UIScreen`).

CocoaPods builds compile without them, but the SwiftPM build fails with
"cannot find 'NSHashTable' in scope" and "cannot find 'UIScreen' in scope".
The imports are harmless under CocoaPods.

Upstreamed in https://github.com/bluesky-social/bluesky-video/pull/94. Drop once
a release with it is out.
