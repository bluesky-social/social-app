# @expo/cli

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

## build/src/prebuild/setupSwiftPM.js - name the app target for SwiftPM setup

Prebuild-only change; no runtime/app impact.

With Swift Package Manager, `expo prebuild` runs React
Native's `setup-apple-spm.js add` without `--product-name`. The script then
refuses any project with more than one application target ("multiple
application targets (Bluesky, BlueskyClip); pass --app-name to
disambiguate"), so our App Clip breaks every prebuild.

The patch passes the main target's name, from the same `getProjectName`
helper the rest of prebuild uses, to both `add` and `update`. `update` doesn't
reuse the target recorded in `.spm-injected.json` and fails the same way.

Still present in @expo/cli 59.0.3. Reported in
https://github.com/expo/expo/issues/55713, fixed by
https://github.com/expo/expo/pull/55714. Drop once a release has it.
