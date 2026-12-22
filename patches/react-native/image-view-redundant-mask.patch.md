## RCTViewComponentView.mm Patch - Every image is rendered offscreen on iOS

When a view clips its content, `invalidateLayer` puts a `CAShapeLayer` mask on
each of its `UIImageView` subviews. `expo-image` and `Image` views always clip,
so every image gets one, and Core Animation renders each masked layer offscreen
in its own render pass.

The mask is only needed when there is a border or when padding insets the image.
Otherwise the container already clips the image to the same shape. The patch
skips the mask in that case. The check allows for rounding errors because
`expo-image` autoresizes its image view, which leaves its frame up to 1e-5 pt
off.

On an iPhone 14 (Release build, scrolling the feed at 2,500 pt/s), render passes
per frame went from 13.2 to 8.1 and GPU active time from about 172 to 146 ms per
second. It ran at 60 fps both ways. Rounded images differ slightly in the
antialiasing of their edges, which used to be antialiased twice.

- Reproducer: https://github.com/mozzius/image-mask-repro
- Issue: https://github.com/react/react-native/issues/61241
- Upstream PR: https://github.com/react/react-native/pull/61242

**TODO: Remove this once a React Native release includes https://github.com/react/react-native/pull/61242.**
