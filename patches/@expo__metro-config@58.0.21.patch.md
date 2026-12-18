# @expo/metro-config

## Lazy default and namespace imports under live bindings (APP-4356)

Touches `build/transform-plugins/importExportLiveBindings.js` only. Every hunk
is marked `// PATCHED`.

### Why

`metro.config.ts` sets `experimentalImportSupport: true` and
`inlineRequires: true`, so Expo's live-bindings import/export transform rewrites
our ESM imports and Metro's inline-requires plugin is then meant to move each
`require` to its first use. For default and namespace imports the transform
emits:

```js
var _lande = require('lande')
var _lande2 = _interopDefault(_lande) // or _interopNamespace(_lande)
```

Metro's inline-requires (`getInlineableModule` in
`metro-transform-plugins/src/inline-requires-plugin.js`) can't inline either
line: `_interopDefault` is a module-scope function binding (`isRequireInScope`
bails), and its argument is an identifier, not a string literal. So every
default/namespace import in the app (~3,400 in the Android bundle) was required
eagerly when its parent module ran, pulling large parts of the module graph into
startup. On a Pixel 7a profiling build, module evaluation before first render
went from 79 ms to 2 ms with this patch.

Turning live bindings off (`EXPO_UNSTABLE_LIVE_BINDINGS=false`) isn't an option:
the legacy `importExportPlugin` throws "Module string names are not supported"
on `export {delete$0 as 'delete'}` in `@atproto/lex-client`.

### What

When the transform worker passes `importAll` (it always does when import support
is on, as `_$$_IMPORT_ALL`), DEFAULT and NAMESPACE imports become:

```js
var _lande2 = _$$_IMPORT_ALL('lande')
```

`_$$_IMPORT_ALL` is already in `inlineableCalls` for both inline-requires and
collect-dependencies, so the call is inlined at each use and still registered as
a dependency. References keep reading `_lande2.default`.

The other two hunks stop the now-unused `require` local from coming back: the
default/namespace local no longer marks the `require` local as referenced, and no
bare side-effect `require('y')` is emitted for a source whose default/namespace
import is used (the lazy `importAll` call loads it). If the same source also has
named imports, `var _y = require('y')` is still emitted as before.

### Semantics

Paired with the `importAll` runtime change in `patches/@expo__cli@58.1.19.patch`
(see its `.patch.md`), this matches today's helpers:

- Default imports: `importAll` returns `exports` for `__esModule` modules and a
  namespace whose `default` is `exports` otherwise, the same `.default` as
  `_interopDefault`.
- Namespace imports: ESM modules get `exports` itself. CJS modules get a
  namespace that forwards to the exports with getters, like
  `_interopNamespace`, so values stay live and CJS getters aren't invoked. The
  one difference is that importers now share one namespace object per module.
- Evaluation order: a module imported only for its default/namespace binding now
  runs on first use rather than at import time, like every other inlined
  `require`.

### When to drop

When https://github.com/expo/expo/pull/55795 ships in an SDK 58 `@expo/metro-config`
and `@expo/cli` release. Drop both patches together: this transform on its own
would fall back to Metro's copying `importAll`, which invokes CJS getters.
