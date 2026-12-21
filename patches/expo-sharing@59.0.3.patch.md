## expo-sharing Patch

### Android: settle a share that was sent to this app

`shareAsync` keeps its promise pending until the chooser returns an activity
result, and rejects any other share while one is pending. When the user picks
this app in the chooser, the shared file is delivered to its own running
activity through `onNewIntent`. That activity never finishes, so the result
never comes back: the promise stays pending and every later share in the app
fails with "Another share request is being processed now" until it restarts.

The patch resolves the pending promise when the activity receives a share
intent.

In SDK 59 the module moved to the Expo Modules API 2.0, and `shareAsync` waits
for the chooser through an `ActivityEventListener` on the React context instead
of a module-level `pendingPromise`. The fix now lives in that listener's
`onNewIntent`, which removes the listener and resumes the wait, like
`onActivityResult` does. Unchanged upstream as of 59.0.1. expo-sharing ships a prebuilt Android library, so the patch only takes
effect while it is listed in `expo.autolinking.android.buildFromSource` in
`package.json`.

**TODO: Remove if upstream settles the promise when sharing to the host app.**
