# @react-native/normalize-colors patch

`normalizeColor` caches parsed color strings, but every cache hit deleted and
re-inserted its entry to keep LRU order, which costs about three times a
single `Map.get`. `processColor` calls it for every color prop on every diff,
so in a 20s feed scroll on an iPhone 14 this was about 47ms of JS-thread time,
37ms of it in that re-insert.

Backport of https://github.com/react/react-native/pull/60502, which makes a hit
a single `get` and evicts first-in-first-out. It landed on `main` on December
3, 2026 as commit `f559f3c70d29272d005a4e7b6c103b5875eb0ad6`, and is not in
0.88-stable or 0.89-stable.

**TODO: Remove after upgrading to a React Native release containing
`f559f3c70d29`.**
