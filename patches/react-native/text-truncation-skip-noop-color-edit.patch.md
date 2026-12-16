## RCTTextLayoutManager.mm Patch - Truncated text is laid out twice on the main thread on iOS

When a `Text` with `numberOfLines` is truncated, `drawAttributedString:` calls
`processTruncatedAttributedText:`, which gives the truncated range the
foreground and background colors of the character before it. It did this by
removing and re-adding both attributes every time. Each edit to the text
storage throws its layout away, so `NSLayoutManager` laid the text out again on
the main thread, on every draw of truncated text. The range almost always has
those colors already, so the edits changed nothing.

The patch only edits a color when it would actually change. This also lets
`prepared-text-layout` work for truncated text: before, the fix-up threw the
prepared layout away during the draw.

On an iPhone 14 (Release RNTester build of React Native main, 30s scroll
through a 1000-row feed-like list), main-thread time in `drawAttributedString:`
went from about 1,090ms to 650ms with this alone, and to 140ms together with
prepared layouts. The fix-up itself went from about 475ms to 3ms.

- Reproducer: https://github.com/mozzius/text-truncation-relayout-repro
- Issue: https://github.com/react/react-native/issues/60872
- Upstream PR: https://github.com/react/react-native/pull/60873

Merged upstream as react/react-native@4254449fd47, after the 0.89 branch cut,
so 0.89.1 doesn't include it.

**TODO: Remove this once a React Native release includes https://github.com/react/react-native/pull/60873.**
