# expo-contacts

## iOS: create the contact store on first use (APP-4414)

Backport of https://github.com/expo/expo/pull/55767, which ships in SDK 59.
The PR's Swift changes apply to 58.0.10 unchanged; only its changeset is left
out. The one addition is `import Contacts` in `ios/next/ContactsObserver.swift`,
which upstream got from https://github.com/expo/expo/pull/54302. Without it,
`CNContactStore` isn't in scope there.

### Why

Expo creates every module on the JS thread before the bundle runs.
`ContactsNextModule` had `private let contactStore = CNContactStore()`, and
creating a store makes blocking XPC calls to tccd and contactsd. On an
iPhone 14 cold launch (xctrace) it cost 2.8 ms of CPU and 4.4 ms of wall time,
although we never use the module (we only import `expo-contacts/legacy`).

### What

- `ContactsNextModule` keeps the store in a `static let`, which Swift
  initializes lazily and thread-safely on first use.
- `CNContactStoreDidChange` is only posted while a store exists in the
  process. Before, the eager store in `ContactsNextModule` kept one alive, so
  both modules' change listeners worked. `ContactsObserver` now creates (and
  holds) a store when observing starts and drops it when observing stops, and
  the legacy `ContactsModule` uses `ContactsObserver` too instead of its own
  copy of the observer code.

**TODO: Remove when we upgrade to Expo SDK 59 (#12731).**
