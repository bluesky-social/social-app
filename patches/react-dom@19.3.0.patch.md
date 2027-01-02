# react-dom@19.3.0.patch

Fixes components inside a hidden `<Activity>` keeping an old context value when
it's shown again, such as the Notifications tabs after a theme change.

This is the web copy of
[`react-pr-38547-106789f4e4.patch`](react-native/react-pr-38547-106789f4e4.patch),
a partial backport of https://github.com/facebook/react/pull/38547. See
[its notes](react-native/react-pr-38547-106789f4e4.patch.md) for the cause.

**TODO: Remove after upgrading to a react-dom release containing `106789f4e4`.
19.3.1 does not.**
