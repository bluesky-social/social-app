## expo-system-ui Patch

### Web: import normalizeColor from react-native-web 0.22

`getBackgroundColorAsync` required `react-native-web/dist/cjs/modules/normalizeColor`.
react-native-web 0.22 is ESM only and has no `dist/cjs`, so the web bundle
fails to resolve it. The patch imports
`react-native-web/dist/exports/StyleSheet/compiler/normalizeColor.js`, as
upstream does since https://github.com/expo/expo/pull/53663.

**TODO: Remove when we upgrade to Expo SDK 59.**
