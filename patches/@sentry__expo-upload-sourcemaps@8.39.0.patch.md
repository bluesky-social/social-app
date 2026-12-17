# @sentry/expo-upload-sourcemaps patch

Adds `--dist $SENTRY_DIST` to the `sentry-cli sourcemaps upload` call, when the
env var is set. Symbolication matches on debug IDs so this isn't strictly
required, but it keeps OTA sourcemap artifacts associated with the commit hash
(`dist`) in the Sentry UI, matching the runtime `dist` set in
`src/logger/sentry/setup/index.ts`.

Since 8.39.0 the script has two upload paths: the default `@sentry/cli` v3
one, which uploads each bundle and sourcemap pair (patched here), and an
opt-in `sentry` v4 one behind `SENTRY_CLI_V4=1`, which uploads the whole
directory and is not patched. We don't set `SENTRY_CLI_V4`.
