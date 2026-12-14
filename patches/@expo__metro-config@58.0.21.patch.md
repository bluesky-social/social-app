## @expo/metro-config Patch

### Web: match the react-native-web 0.22 exports

The transform that rewrites `react-native` imports on web points named imports
at `react-native-web/dist/exports/<Name>` and everything else at
`react-native-web/dist/index`. With react-native-web 0.22:

- `dist/index` goes through the new `exports` map to `dist/index/index.js`,
  which doesn't exist. Metro falls back to `dist/index.js`, but warns on every
  web bundle. The patch imports `dist/index.js`.
- `CheckBox`, `InteractionManager`, `Picker`, `ProgressBar`, `Touchable` and
  `YellowBox` no longer exist, so the patch drops them from the list, and adds
  the new `AssetRegistry`, `PlatformColor`, `useAnimatedColor`,
  `useAnimatedValue` and `useAnimatedValueXY`.

Same change as upstream in https://github.com/expo/expo/pull/53663.

**TODO: Remove when we upgrade to Expo SDK 59.**
