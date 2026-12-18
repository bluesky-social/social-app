# @expo/cli

## build/metro-require/require.js - `importAll` forwards to CJS exports (APP-4356)

Runtime half of the lazy default/namespace imports change in
`patches/@expo__metro-config@58.0.21.patch` (see its `.patch.md`). With that
transform, default and namespace imports go through `_$$_IMPORT_ALL` instead of
the per-module `_interopDefault` / `_interopNamespace` helpers, so `importAll`
has to behave like those helpers:

- For non-`__esModule` exports it defines getters (or copies the existing
  getter descriptors) instead of copying values. Copying invoked every CJS
  getter up front (react-native's index has ~96 lazy getters) and froze values
  that the module later reassigns.
- The cached namespace is cleared after a module's factory returns, because one
  built from inside a require cycle may predate some of the module's exports.
- One `modules.get` on the cached path instead of `has` plus two `get`s.

Same code as https://github.com/expo/expo/pull/55795. Drop together with the
`@expo/metro-config` patch once that ships.

## build/src/start/server/serverLogLikeMetro.js - keep the error message in web terminal logs

Dev-server-terminal-only change; no runtime/app impact.

React 19 appends owner stacks to dev warnings, so a web `console.error`
arrives at the CLI as one merged string (`"<message>\n    at ..."`). The
reporter replaces the whole argument with the symbolicated stack block and
dropped the parsed message, printing a blank `Web ERROR` with only a code
frame and call stack.

The patch prepends `error.message` (when non-empty) to the returned stack
block. Native logs are unaffected (message and stack arrive as separate
arguments there).

Still present in @expo/cli 58.1.19 (2026-11-03) and on expo/expo `main` as of 2026-10-16
(the `// NOTE: Message is printed above stack by the default Metro logic`
comment is unchanged). Unreported upstream; worth filing against expo/expo
referencing expo/expo#46584.

`expo` depends on `@expo/cli@^58.1.19` (caret), so a lockfile refresh that
picks up a newer 58.x CLI will leave this patch key unused and fail the
install until the key is bumped.
