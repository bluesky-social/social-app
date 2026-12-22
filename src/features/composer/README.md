# Composer

## TL;DR

- **What it is:** the next composer's engine. A per-session store holds a thread
  of posts, their attachments, and interaction settings, and runs media uploads
  and link resolution in the background. React is only the view layer.
- **How a post gets out:** edit the store, take a snapshot, `planThread()` turns
  it into validated records without writing anything, then `writeThreadPlan()`
  sends that exact plan as one `applyWrites` call.
- **Uploads are eager:** media starts processing and uploading as soon as it is
  added, so publishing usually just writes records.
- **Status:** the store, adapters, planner, and writer are built and covered by
  unit tests; manual checks so far cover the iOS simulator and Chrome, not
  Android. Drafts save and restore through the existing draft storage. None of
  it is wired into the production composer UI yet. Today the only UI is the
  developer tester (**Settings > Developer options > Debug Composer**).
- **The one rule to remember:** a failed write may still have committed,
  unless it was refused before sending or with a 4xx other than a 408/499
  timeout. Keep the exact plan and reconcile; never blindly retry with new
  record keys.
- **Contracts live in the code:** each module's docblocks are the source of
  truth for its behavior. This README is the map.

## Architecture

```text
 Inputs                         Session (one per open composition)
 ------                         ----------------------------------
 ComposerOpts ---+
                 +- adapters -> createThreadStore() -> React hooks -> UI
 Saved draft ----+                   |    ^
                                     |    | status, blobs, metadata
 Picker / paste -- addMedia() ------>|    |
                                     +-> upload service -> image/video workers
                                     +-> link resolver  -> record/card lookups
                                     |
                                     v
                snapshot -> planThread() -> ThreadPlan -> writeThreadPlan()
                            (no record writes)            (one applyWrites)
```

| Piece               | Job                                                                                                             | Code                                                               |
| ------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Adapters            | Turn composer intents, saved drafts, and pasted media into store input without I/O. Rejections go to `onError`. | [adapters/](adapters/)                                             |
| Store               | Owns the composition, exposes `actions`, publishes immutable snapshots.                                         | [store/index.ts](store/index.ts), [store/types.ts](store/types.ts) |
| Upload service      | One attempt per media item: ownership, retries, retained compression, telemetry.                                | [store/uploads/service.ts](store/uploads/service.ts)               |
| Workers             | Prepare, compress, and upload images and video using the app's existing media code.                             | [store/uploads/workers.ts](store/uploads/workers.ts)               |
| Link resolver       | Resolves URLs into quote records or link cards, per post and slot, cancelling superseded lookups.               | [store/linkResolver.ts](store/linkResolver.ts)                     |
| Hooks               | React subscriptions and live rich-text feedback.                                                                | [hooks.tsx](hooks.tsx)                                             |
| Planner             | Snapshot to validated records: preflight, embeds, reply chain, gates.                                           | [planner.ts](planner.ts)                                           |
| Writer              | Sends a successful plan once and classifies the failure.                                                        | [writer.ts](writer.ts)                                             |
| Drafts              | Saves a snapshot as a draft plus its local media; restore goes through the adapters.                            | [drafts/](drafts/)                                                 |
| Errors and messages | Optional per-session diagnostics; failure codes localized at the UI edge.                                       | [errorReporting.ts](errorReporting.ts), [messages.ts](messages.ts) |

## Data model

There is one store per open composition. Posts have stable IDs, and their order
is the insertion order of `state.posts`. Reordering changes that order, not the
identity of posts, media, or their background work.

Each post has plain text, languages, self-labels, explicit tags, an optional
topic, and two slots:

| Slot                 | Contents                                                    |
| -------------------- | ----------------------------------------------------------- |
| `attachments.record` | One quoted post, feed, list, or starter pack                |
| `attachments.media`  | One images group, video, GIF, external card, or chat invite |

Both slots can coexist; the planner combines them into `recordWithMedia`. One to
four images publish as `app.bsky.embed.images`, five to ten as
`app.bsky.embed.gallery`. A reply target is separate from both slots.

A known URL reserves its slot before resolving: bsky.app record URLs the record
slot, everything else the media slot. A short link (`go.bsky.app`) can expand
to either, so it waits outside both as the post's pending link
(`pendingLinkUri`). Its result only fills an empty or failed slot and never
displaces anything; see `applyPendingLinkResolution` in
[store/index.ts](store/index.ts). Planning ignores it.

Threadgate and postgate settings are shared across the composition.
`threadgateAllowRules: undefined` means everybody can reply; `[]` means nobody.
Empty postgate embedding rules allow quoting. Unknown rule types are preserved
so editing never silently broadens permissions.

Rich text is derived, not stored. Hooks give fast regex-only feedback; the
planner runs the shared
[`resolveRichText`](../../lib/api/resolveRichText.ts) for authoritative
facets, mentions, and link shortening.

## Using the store

A session owner supplies clients, the account PDS URL, analytics, default
languages, and optional initial content:

```ts
import {createThreadStore} from '#/features/composer/store'

const store = createThreadStore({
  resolvers: {appviewClient, chatClient},
  pdsClient,
  pdsUrl, // currentAccount.pdsUrl ?? currentAccount.service
  analytics, // useAnalytics()
  defaultLanguages: [primaryLanguage], // useLanguagePrefs()
  initialState: {posts: [{text: 'Hello world'}]},
  onError, // Optional per-session reporting policy.
})

const [postId] = Object.keys(store.getState().posts)
store.actions.setPostText(postId, 'Updated text')
const added = store.actions.addPost('after', postId)
if (added) store.actions.setPostText(added.addedPostId, 'Second post')

// The session owner calls this on replacement or unmount.
store.destroy()
```

- Create the store once per session, not per render, and provide it with
  `ThreadStoreProvider`. Read with `useThreadState()`, `useThreadPost(postId)`,
  and `useThreadStore()`. The provider does not own the store's lifecycle.
- Edit only through `actions`. Snapshots are read-only. Focus, dialogs,
  callbacks, and publish state live outside the store.
- `defaultLanguages` fills any post created without languages; an explicit
  `setPostLanguages(postId, [])` is still allowed.
- State holds failure codes, not copy. Localize them at the edge with
  `getUploadFailureMessage` and `getLinkFailureMessage` from
  [messages.ts](messages.ts).
- [The tester session hook](../../screens/DebugComposer/useTesterSession.ts)
  is the working integration example. See
  [tester coverage](../../screens/DebugComposer/COVERAGE.md) for how to
  open the tester, its controls, and what has been verified by hand.

## Publishing

`planThread({snapshot, dependencies, preflight, onError})` returns
`{ok: true, input, posts, writes}` or `{ok: false, error}`. It plans one
immutable snapshot, does not wait for pending uploads, and writes no records
(it may upload card/GIF thumbnails). Plan again after edits. Topics are
written only with `preflight.includeTopics`, which callers must set from the
`TopicsEnable` feature gate; it is required so it can't be forgotten.

`writeThreadPlan({plan, pdsClient, onError})` checks the plan's repo against the
signed-in account and sends it unchanged as one `applyWrites`:

| Outcome                                         | Meaning                    | Caller does                                              |
| ----------------------------------------------- | -------------------------- | -------------------------------------------------------- |
| Resolves with URIs                              | Published                  | `store.reportPublished({plan})`                          |
| `WritePreconditionError`                        | Nothing was sent           | Fix the plan or session                                  |
| `WriteRejectedError` (4xx except 408/499)       | Nothing was committed      | May retry the same plan                                  |
| Anything else (transport, abort, 5xx, 408, 499) | May or may not have posted | Keep the exact plan, reconcile, `reportPublishUncertain` |

After a confirmed write it saves the plan's topics as the account's recent
topics. The writer never retries. Production integration must own
duplicate-submission protection, publish state, and reconciliation; the tester
keeps the attempted plan in memory only.

## Drafts

`createDraftSaver({store, client, defaultLanguages})` saves one session's
drafts in the existing composer's format, through the same draft endpoints and
local media storage, so either composer opens the other's drafts. Create it
with the store, before any edit. `save()` resolves with `{ok: true, draftId}`
or `{ok: false, error}`; saves run one at a time.

A save converts the snapshot with `serializeDraft`, copies new media into
draft storage under new paths, then creates or updates the draft. Only then
does the store adopt the draft ID (staying dirty if it was edited meanwhile),
and the saver deletes stored media that neither the saved draft nor the
composition still uses. A rejected save deletes its new copies; an uncertain
one keeps them, and saving again after an uncertain create may duplicate the
draft. Like the existing composer's save, a successful save waits up to about
five seconds for the drafts index to list the saved contents, so a refreshed
list doesn't reopen a stale version.

What a draft can't hold:

- **Replies:** fail with `reply-not-supported`.
- **Per-post languages:** drafts have one list for the thread, taken from the
  first post that has any, else the account default.
- **Explicit tags:** dropped.
- **Previews:** cards, GIFs, and unresolved quotes or links are saved as URLs
  and resolved again on restore. Resolved quotes are saved as strong refs and
  also fetched again on restore, so they get the usual block and embedding
  checks. A draft post holds one URL, so an unresolved quote next to a card or
  GIF is dropped.

Media is saved from local bytes and never waits for an upload. Native videos
store their compressed output when it exists, which the upload service keeps
past upload for this; otherwise the source. Web always stores the source,
since its compressed output is a memory buffer. Restoring a video runs the
normal upload flow, which compresses it again if it is 25 MB or more; skipping
that needs a draft schema flag (APP-4450).

Opening a draft leaves out media whose local file isn't on this device (saved
on another device, or deleted since), as the existing composer does. A post
left with no media also loses its self-labels.

## Open work

- **Production UI:** not wired into the app's composer yet. Tag typeahead and
  external-card suggestions are not planned; the tester's tags are a plain
  comma-separated input, and its topic is free text rather than a topic
  search.
- **Temporary media purge:** the session deletes every temporary file it
  creates (compressed images and videos, readable video copies, GIF and link
  card thumbnails) once nothing needs it, at the latest on `destroy`. It does
  not own picked or edited sources, which belong to the caller, or the
  compressors' scratch files while they run, so purges should only need to
  catch those. `purgeTemporaryImageFiles` (`src/state/gallery.ts`,
  native only, run on legacy composer close and from Settings) wipes
  `bsky-composer/`, `ImagePicker/`, and `ImageManipulator/` wholesale. Running
  it during uploads deletes their files, so production wiring must decide when
  the composer purges. The store never calls it. Settings > "Clear image
  cache" also runs `purgeCompressedVideos` (`src/lib/media/video/cleanup.ts`),
  which deletes every `<UUID>.mp4` in the iOS temp directory and the Android
  cache directory. That is where the native compressor writes its output, so
  it includes the store's in-flight or retained compressed videos. A retained
  output that disappears is caught by the size check on retry and recompressed,
  and a draft save falls back to the source, but an upload reading the file at
  that moment would fail. Production wiring must account for both purges.
- **Unmeasured memory risks:** image compression is capped at two at a time
  and video compression at one, across posts and stores, but neither has a
  timeout (a timeout would free the slot while native work continues). Check a
  thread with 3–4 videos on low-end Android before changing either. On web, a
  video left in a retryable failed state also keeps its compressed output (a
  full `ArrayBuffer`) until it is retried, removed, or the session ends, with
  no byte budget across posts. If that matters, budget idle web entries or
  skip idle retention on web; retry then recompresses.
- **Web media sources:** the caller owns the URIs it hands the store. Picker
  `blob:` URLs are never revoked today (the legacy composer doesn't either),
  and workers read them lazily, so production wiring must revoke each one only
  after its last reader: upload done, item removed, or session destroyed. The
  shared picker also turns web images into base64 data URIs for the legacy
  composer, roughly a third larger than the bytes. The store accepts `blob:`
  URLs, so the new composer can skip that conversion once it owns revocation.

## Where to make changes

| Concern                                                   | Start here                                                                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| State, commands, ownership, async coordination            | [store/index.ts](store/index.ts), [store/types.ts](store/types.ts), [store/](store/)                                           |
| Upload attempt lifetimes, retained compression, telemetry | [store/uploads/service.ts](store/uploads/service.ts), [retained compression](store/uploads/createRetainedCompressionCache.ts)  |
| Real image/video workers and dependency injection         | [store/uploads/workers.ts](store/uploads/workers.ts), [store/uploads/dependencies.ts](store/uploads/dependencies.ts)           |
| Media source preparation and paste/drop inputs            | [store/uploads/prepareMediaSource.ts](store/uploads/prepareMediaSource.ts), [adapters/pastedMedia.ts](adapters/pastedMedia.ts) |
| Composer intents and inbound drafts                       | [adapters/index.ts](adapters/index.ts)                                                                                         |
| Saving drafts and their local media                       | [drafts/createDraftSaver.ts](drafts/createDraftSaver.ts), [drafts/serializeDraft.ts](drafts/serializeDraft.ts)                 |
| React subscriptions and text derivation                   | [hooks.tsx](hooks.tsx)                                                                                                         |
| Preflight, embeds, reply chains, gates, record validation | [planner.ts](planner.ts)                                                                                                       |
| Post text preparation shared with the legacy composer     | [lib/api/resolveRichText.ts](../../lib/api/resolveRichText.ts)                                                                 |
| Sending an already successful plan                        | [writer.ts](writer.ts)                                                                                                         |
| Per-session diagnostic contract                           | [errorReporting.ts](errorReporting.ts)                                                                                         |
| Developer controls and session/attempt lifetime           | [tester](../../screens/DebugComposer/DebugComposer.tsx), [debug route](../../screens/DebugComposer/index.tsx)                  |

Run the composer tests with
`pnpm test src/features/composer src/screens/DebugComposer`. Changes to
shared video code also need `pnpm test src/lib/media/video`.
