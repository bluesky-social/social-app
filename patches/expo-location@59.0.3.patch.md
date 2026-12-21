# expo-location

## getMotionActivityAsync - no Promise.withResolvers

SDK 59 added `getMotionActivityAsync`, which builds its promise with
`Promise.withResolvers` (Chrome 119, Firefox 121, Safari 17.4). The function
is iOS-only and we never call it, but it still lands in the web bundle, so
`pnpm check-web-browser-support` fails. The patch builds the promise by hand,
in both `src/` and `build/` because Metro can resolve either.

Drop once expo-location stops using `Promise.withResolvers`, or our
browserslist allows it.
