# @expo/metro-config

## Lazy default and namespace imports under live bindings (APP-4356)

Backport of https://github.com/expo/expo/pull/55806, which fixes
https://github.com/expo/expo/issues/55792. Touches
`build/transform-plugins/importExportLiveBindings.js` and
`build/transform-plugins/helpers.js`. Both files are the PR's sources (head
`d40d10ae6ec`) compiled with the package's own `expo-build`. The PR's
TypeScript for these two files has the same base as 58.0.21, so they drop in
whole. Its Noxcturnal changes aren't included, because our app always falls
back to the Babel transform (custom `babel.config.js`).

### Why

`metro.config.ts` sets `experimentalImportSupport: true` and
`inlineRequires: true`, so imports should be required lazily at first use.
Expo's live-bindings transform emits default and namespace imports as

```js
var _lande2 = _interopDefault(require('lande'))
```

Metro's inline-requires can't inline that (the callee is a module-scope
binding), so ~3,400 default/namespace imports were evaluated eagerly when their
parent module ran.

Turning live bindings off (`EXPO_UNSTABLE_LIVE_BINDINGS=false`) isn't an
option: the legacy transform throws "Module string names are not supported" on
`export {delete$0 as 'delete'}` in `@atproto/lex-client`.

### What

With `inlineRequires` on, each default/namespace import becomes a cache plus a
getter, and every read calls the getter:

```js
var _lande2;
function _lande2Getter() {
  return _lande2 || (_lande2 = _interopDefault(require(_dependencyMap[1])));
}
(0, _lande2Getter().default)(postText);
```

Semantics are unchanged apart from evaluation order. The same interop helpers
run, just later, so each importer still gets its own live namespace object.
Explicit side-effect imports (`import 'x'`) stay eager even when the same module
is also imported by name, and a namespace read during a require cycle isn't
cached.

### Cost

Hermes bytecode grows by ~750 KB (+1.9%, minified Android bundle compiled with
`hermesc -O`), because every import gets its own getter function.

### When to drop

Once https://github.com/expo/expo/pull/55806 ships in an SDK 58
`@expo/metro-config` release.

## Web: match the react-native-web 0.22 exports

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
