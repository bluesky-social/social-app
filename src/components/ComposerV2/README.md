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
  Android. They are not yet wired into the production composer UI or draft
  saving. Today the only UI is the developer tester (**Settings > Developer
  options > Debug Composer**).
- **The one rule to remember:** a failed write may still have committed,
  unless it was refused before sending or with a 4xx other than a 408/499
  timeout. Keep the exact plan and reconcile; never blindly retry with new
  record keys.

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

| Piece               | Job                                                                                                                       | Code                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Adapters            | Turn composer intents, saved drafts, and pasted media into store input. Synchronous; no I/O (rejections go to `onError`). | [adapters/](adapters/)                                             |
| Store               | Owns the composition, exposes `actions`, publishes immutable snapshots.                                                   | [store/index.ts](store/index.ts), [store/types.ts](store/types.ts) |
| Upload service      | One attempt per media item: ownership, retries, retained compression, telemetry.                                          | [store/uploads/service.ts](store/uploads/service.ts)                     |
| Workers             | Prepare, compress, and upload images and video using the app's existing media code.                                       | [store/uploads/workers.ts](store/uploads/workers.ts)                               |
| Link resolver       | Resolves URLs into quote records or link cards, per post and slot, cancelling superseded lookups.                         | [store/linkResolver.ts](store/linkResolver.ts)                     |
| Hooks               | React subscriptions and live rich-text feedback.                                                                          | [hooks.tsx](hooks.tsx)                                                   |
| Planner             | Snapshot to validated records: preflight, embeds, reply chain, gates.                                                     | [planner.ts](planner.ts)                                           |
| Writer              | Sends a successful plan once and classifies the failure.                                                                  | [writer.ts](writer.ts)                                             |
| Errors and messages | Optional per-session diagnostics; failure codes localized at the UI edge.                                                 | [errorReporting.ts](errorReporting.ts), [messages.ts](messages.ts)                 |

## Data model

There is one store per open composition. Posts have stable IDs, and their order
is the insertion order of `state.posts`. Reordering changes that order, not the
identity of posts, media, or their background work.

Each post has plain text, languages, self-labels, explicit tags, and two slots:

| Slot                 | Contents                                                    |
| -------------------- | ----------------------------------------------------------- |
| `attachments.record` | One quoted post, feed, list, or starter pack                |
| `attachments.media`  | One images group, video, GIF, external card, or chat invite |

Both slots can coexist; the planner combines them into `recordWithMedia`. One to
four images publish as `app.bsky.embed.images`, five to ten as
`app.bsky.embed.gallery`. A reply target is separate from both slots. A short
link still resolving waits outside both in `pendingLinkUri`; see
[Attachment and asynchronous ownership](#attachment-and-asynchronous-ownership).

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
import {createThreadStore} from '#/components/ComposerV2/store'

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
- [The tester session hook](../../view/screens/DebugComposer/useTesterSession.ts)
  is the working integration example.

## Publishing

`planThread({snapshot, dependencies, preflight, onError})` returns
`{ok: true, input, posts, writes}` or `{ok: false, error}`. It plans one
immutable snapshot, does not wait for pending uploads, and writes no records
(it may upload card/GIF thumbnails). Plan again after edits.

`writeThreadPlan({plan, pdsClient, onError})` checks the plan's repo against the
signed-in account and sends it unchanged as one `applyWrites`:

| Outcome                                         | Meaning                    | Caller does                                              |
| ----------------------------------------------- | -------------------------- | -------------------------------------------------------- |
| Resolves with URIs                              | Published                  | `store.reportPublished({plan})`                          |
| `WritePreconditionError`                        | Nothing was sent           | Fix the plan or session                                  |
| `WriteRejectedError` (4xx except 408/499)       | Nothing was committed      | May retry the same plan                                  |
| Anything else (transport, abort, 5xx, 408, 499) | May or may not have posted | Keep the exact plan, reconcile, `reportPublishUncertain` |

## Try it

Open **Settings > Developer options > Debug Composer**, or
`/sys/debug-composer` (`bluesky://sys/debug-composer` on native). It needs
developer mode (or a dev build) and a signed-in account.

It is not a sandbox: media uploads are real, **Plan records** builds and
validates records without publishing, and publishing is a separate opt-in
button that writes to your account. Nothing is saved as a draft. See
[tester coverage](../../view/screens/DebugComposer/COVERAGE.md) for controls,
test IDs, and what has been verified by hand.

## Open work

- **Production UI:** not wired into the app's composer yet. Tag typeahead and
  external-card suggestions are not planned; the tester's tags are a plain
  comma-separated input.
- **Drafts:** restoring a draft into the store works; saving one does not. See
  [Deferred draft design](#deferred-draft-design).
- **Temporary media purge:** `purgeTemporaryImageFiles` (`src/state/gallery.ts`,
  native only, run on legacy composer close and from Settings) wipes
  `bsky-composer/`, `ImagePicker/`, and `ImageManipulator/` wholesale. Running
  it during uploads deletes their files, so production wiring must decide when
  the composer purges. The store never calls it. Settings > "Clear image
  cache" also runs `purgeCompressedVideos` (`src/lib/media/video/cleanup.ts`),
  which deletes every `<UUID>.mp4` in the iOS temp directory and the Android
  cache directory. That is where the native compressor writes its output, so
  it includes the store's in-flight or retained compressed videos. A retained
  output that disappears is caught by the size check on retry and recompressed,
  but an upload reading the file at that moment would fail. Production wiring
  must account for both purges.
- **Unmeasured memory risks:** image compression is capped at two at a time
  but has no timeout (a timeout would free the slot while native work
  continues), and video compression has no concurrency cap. Check a thread with
  3–4 videos on Android and web before changing either.

---

## Reference

Detailed contracts behind the code, mainly for agents and anyone changing the
internals. Read the section for the area you are touching.

### Where to make changes

| Concern                                                   | Start here                                                                                                              |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| State, commands, ownership, async coordination            | [store/index.ts](store/index.ts), [store/types.ts](store/types.ts), [store/](store/)                        |
| Upload attempt lifetimes, retained compression, telemetry | [store/uploads/service.ts](store/uploads/service.ts), [retained compression](store/uploads/createRetainedCompressionCache.ts)   |
| Real image/video workers and dependency injection         | [store/uploads/workers.ts](store/uploads/workers.ts), [store/uploads/dependencies.ts](store/uploads/dependencies.ts)                        |
| Media source preparation and paste/drop inputs            | [store/uploads/prepareMediaSource.ts](store/uploads/prepareMediaSource.ts), [adapters/pastedMedia.ts](adapters/pastedMedia.ts)          |
| Composer intents and inbound drafts                       | [adapters/index.ts](adapters/index.ts)                                                                                  |
| React subscriptions and text derivation                   | [hooks.tsx](hooks.tsx)                                                                                                        |
| Preflight, embeds, reply chains, gates, record validation | [planner.ts](planner.ts)                                                                                                |
| Post text preparation shared with the legacy composer     | [lib/api/resolveRichText.ts](../../lib/api/resolveRichText.ts)                                                                    |
| Sending an already successful plan                        | [writer.ts](writer.ts)                                                                                                  |
| Per-session diagnostic contract                           | [errorReporting.ts](errorReporting.ts)                                                                                                  |
| Developer controls and session/attempt lifetime           | [tester](../../view/screens/DebugComposer/DebugComposer.tsx), [debug route](../../view/screens/DebugComposer/index.tsx) |

### Writing and reconciliation

- The writer requires `validate: true` and never rebuilds the composition or
  retries. A 4xx throws `WriteRejectedError` (with `status` and the original
  `cause`) and reports `apply-writes-rejected` / `retry`. The exceptions are
  408 and 499: a proxy can return those timeouts after forwarding the request,
  so they count as possibly committed.
- Any other failure after dispatch rethrows the raw SDK error and reports
  `apply-writes-failed` / `reconcile`. Retain the exact plan and reconcile its
  URIs; do not replan with new keys or retry automatically.
- The tester keeps the attempted plan in memory only; it has no reconciliation
  engine or durable plan storage. Production integration must own duplicate
  submission protection, publish state, and AppView propagation.
- Failures live in attachment/upload state, adapter rejections, and plan/write
  results. `onError(event, cause?)` adds one per-session reporting policy, not a
  global toast or event bus. Diagnostic causes are not safe UI text or logging
  payloads.

### State ownership and action contracts

- The thread owns `posts`, `replyTo`, `threadgateAllowRules`,
  `postgateEmbeddingRules`, `draftId`, and `isDirty`. Each post owns text,
  languages, labels, tags, attachment slots, and derived picker capacities.
- Initial builders generate post/media IDs, copy editable inputs, and compute
  capacities before eager work begins. Missing or empty initial `posts` creates
  one empty post; empty image input creates no attachment. More than ten initial
  images fails before workers start rather than truncating the composition.
- The store copies editable arrays and nested rules/reply data. Treat
  caller-supplied views and media metadata, and returned snapshots, as
  immutable; nothing freezes them at runtime.
- Mutations preserve structural sharing: replace touched branches, not every
  post. Recognized no-ops return without publishing or notifying; setters do not
  all perform semantic equality checks.
- `addPost(position, postId)` returns `{addedPostId}` only on insertion.
  `addMedia(postId, inputs)` returns accepted `{addedMediaIds}`, including `[]`
  for a valid no-op; absent targets and destroyed stores return `undefined`.
  Selection filters enforce compatibility and capacity, so IDs never describe
  rejected items.
- `movePost(postId, toIndex)` uses the desired final zero-based index and returns
  `{movedPostId}` on a real move. Invalid, missing, same-position, and destroyed
  cases return `undefined`. Only the posts map order changes; post objects and
  their async ownership stay intact.
- `retryAllFailedUploads()` returns `{retriedMediaIds}`. It captures eligible
  image/video failures, including retryable caption failures, in thread order
  and rechecks live eligibility before retrying. Neither individual nor bulk
  retry restarts pending, active, completed, terminal, removed, or destroyed
  work.
- `retryAttachment(postId, slot)` takes `'record'` or `'media'`. It re-resolves
  the slot's same URI only while that slot is a live, retryable failure (for
  example, never after `embedding-disabled` or `quote-author-blocked`, for a
  slot in any other state, or after `destroy`). A late result from a superseded
  attempt is dropped.
- Emptying a post's media slot clears its self-labels, as the existing
  composer does: removing the last image, video, or GIF, or clearing the slot
  with `removeMediaAttachment` (a card included). Removing one image of several
  keeps them. Labels describe media, so they never carry over to a text-only
  post.
- User edits dirty the content; initialization, worker progress, link
  completion, and retries do not.
- `__internalActions.applyUploadStatus` and `applyUploadFailure` are test seams
  that call the private writes directly, skipping the upload service's task and
  compression bookkeeping; they only write state and report errors. Workers
  instead receive one required `UploadAttempt` (see
  `store/uploads/workers.ts`), already bound to its item by the upload service
  (`store/uploads/service.ts`). Its callbacks (`reportStatus`,
  `reportFailure`, `setSourceMetadata`, `setCompressionResult`,
  `setVideoTelemetry`, and the compression cache pair) pass a single
  current-attempt guard there. Caption uploads get their own smaller attempt
  (`reportUploaded`, `reportFailure`), guarded the same way. The service's
  bookkeeping runs first, and what survives reaches the store as an
  `UploadUpdate`, which `applyUploadUpdate` routes to the private `apply*`
  writes.
  `getState`, `subscribe`, `destroy`, `reportError`, `reportPublished`, and
  `reportPublishUncertain` are lifecycle/read/reporting methods, not UI mutation
  shortcuts.
- Naming inside `createThreadStore`: `set*`, `add*`, `move*`, `remove*`,
  `replace*`, and `retry*` are public actions and take positional arguments.
  Private helpers take one object argument (type guards excepted): `apply*`
  write a background result (an upload update or a link resolution) into
  state, `start*` start background work, and `with*` return an updated post
  copy without touching the store.

### Attachment and asynchronous ownership

Settled attachments block incoming link candidates; pending or failed candidates
can be superseded. Explicit record setters replace the record. Removing selected
media does not restore an old suggested card. Record and media destinations stay
independent: a known URL reserves its slot before resolving (bsky.app record
URLs the record slot, everything else the media slot), and a result for the
other slot fails permanently.

An ambiguous URL, today a short link (`go.bsky.app`, including the outbound
`redirect?u=` wrapper), can expand to either a record or a link card, so it
reserves neither slot. It waits as the post's pending link (`pendingLinkUri`,
at most one per post) while it resolves, and media can be added meanwhile. The
pending link only fills gaps; it never displaces anything:

- A record goes to the record slot, a card to the media slot, but only if that
  slot is empty or failed. A pending or resolved candidate there wins and the
  result is dropped, so an explicit quote, a `quoteUri`, or a draft record URL
  always beats a short link in the text. Nothing is cancelled.
- A record-only failure (`embedding-disabled` or `quote-author-blocked`) lands
  in the record slot as a failed record under the same rule and is reported
  with `slot: 'record'`. Any other failure is dropped silently; the pending
  link is not user-visible, so there is nothing to retry.
- The pending link clears either way.

A newer ambiguous URL supersedes the pending link, and one added while both
slots hold resolved attachments is ignored. Setting, adding, or removing
attachments does not touch the pending link, since its result may still land in
the other slot. Removing the post or destroying the store cancels it. The
planner ignores the pending link: a link still resolving is simply not
attached, so it never blocks publishing, and a post holding only a pending link
is empty.

Link resolution runs through a store-independent resolver
([store/linkResolver.ts](store/linkResolver.ts)) keyed per post and destination
(record slot, media slot, or pending link), so replacing or removing one cancels
only its own work. A superseded or cancelled request resolves to nothing, and
the store applies a result only while its request is still the live one for its
destination, checked inside the mutation. Request identity, not the URI,
decides: a newer request for the same URI that starts after the old one settles
but before it applies still wins. So a stale result can neither overwrite
current data nor resurrect a removed attachment. The resolver also classifies
failures (permanent `embedding-disabled` and `quote-author-blocked` versus
retryable `unknown`); a synchronous resolver throw is treated like a rejection.
Because the store's own cancellations never surface, an `AbortError` that does
(a transport timeout) is an ordinary retryable `unknown` failure; it is just not
reported.

`quote-author-blocked` applies to quoted posts only: the viewer blocks the
author, is blocked by them, or blocks them through a list. Feeds, lists, and
starter packs by a blocked creator still attach. Every path into the record
slot gets the same check. The resolver refuses a resolved post, and an
already-resolved post view (an initial `quote` or `setRecordAttachment`)
becomes the same failed slot without a fetch. Such a view whose author has
disabled quoting (`viewer.embeddingDisabled`) likewise fails as
`embedding-disabled`, matching the resolver. Each failure is reported as a
`link-resolution` event, and the planner refuses the failed slot like any other.

Upload tasks are keyed by stable media ID, and the registered task object's
identity is the stale-callback token. Register it before invoking a worker,
because injected workers can report synchronously. Removal, replacement, retry,
and destruction must invalidate ownership before late callbacks can act.
Reordering never cancels or reassigns this work. `destroy()` cancels owned
tasks, invalidates resolution, clears subscribers, and disables session
reporting. Caller-owned planning and scenario promises need their own
attempt/session guards; destruction does not abort external operations.

Published state is plain data, with no functions. A failed `UploadStatus` or
failed `AttachmentResolution` carries a required `retryable: boolean`. Upload
workers must always set it. Retrying goes through the store actions
`retryMediaUpload(postId, mediaId)` and `retryAttachment(postId, slot)`, which
do nothing unless the target is currently a retryable failure. Allowed retry is
not automatic retry. Empty or overlength text and pending or failed attachments
are valid editing states; publication preflight handles readiness.

State holds failure codes, never localized strings, so the store and workers
take no `i18n`. A failed `UploadStatus` carries an `UploadErrorCode`,
`retryable`, and an optional server-supplied `detail`; a failed
`AttachmentResolution` carries a `LinkResolutionErrorCode` and `retryable`.
Each upload error is classified once, by `classifyUploadError` in
`store/uploads/errors.ts`, which also supplies the diagnostic `kind`. Callers
localize at the edge with `getUploadFailureMessage({failure, i18n})` and
`getLinkFailureMessage({code, i18n})` (`messages.ts`). They are plain functions,
so they work inside and outside React; components pass `useLingui().i18n`.
Planner error codes are not localized here. The production `uploadVideo`
dependency binds the global Lingui `i18n` for the shared helper's fallback
copy.

### Media workers and platform boundaries

`pdsClient`, `pdsUrl`, and `analytics` are required store options, so a
caller without an account must not construct a store. `pdsUrl` is the account
PDS URL, used for the video service-auth audience; the shared video API calls it
`dispatchUrl`, and the worker maps it at that call. Analytics carries video
telemetry. The upload service hands the workers their production dependencies
(`store/uploads/dependencies.ts`), and there is no simulated-upload fallback.
The one test seam is `__uploadWorkers`, which replaces a whole worker; wrap it
with `realUploadWorkers` (`store/__tests__/uploadTestUtils.ts`) to run a real
worker with fakes.

**Images:** compress with the existing `compressImage` and
`IMAGE_SIZE_CONFIG_POSTS`, keep prepared MIME/dimensions/size separate from the
original source fields, and upload through the platform PDS blob helper. The
compressor has no abort signal, so cancellation is logical: a late result is
ignored and a cancelled compression never starts the upload. The store imports
the compressor from `#/lib/media/image/compress`, not `#/state/gallery`, so
tests need no UI or native `Platform.Version`.

**Image compression cap:** at most `MAX_CONCURRENT_COMPRESSIONS` (2) images go
through the memory-heavy phase (dimension read when unknown, plus
`compressImage`) at once, across posts, retries, replacements, and stores. A
module-level `createConcurrencyLimit` in `store/uploads/dependencies.ts` is
passed to the worker as the required `limitImageCompression` dependency. The
shared `compressImage` applies the same cap app-wide; the store's limiter
exists because it also covers the dimension read and drops queued work on
cancellation. Video and network uploads are unaffected.
Queued items still report `compressing`; cancelling a queued attempt removes it,
while cancelling a running one keeps the slot until its compression settles.
Tests inject their own limiter, never the singleton.

**Video:** validate metadata, duration, dimensions, MIME, and account limits;
reuse the production compressor and `uploadVideo()` (a wrapper around
`uploadVideoMultipart()`), not the legacy component reducer. Worker phases are
`validating`, `compressing`, `uploading`, and `processing`, as applicable; they
are not all top-level upload states. The video attempt produces only the video
blob. Processing status polls take the attempt's abort signal and tolerate about
four minutes of consecutive failures (a time budget, not a count) before the
attempt fails with the last poll's error; any good poll resets the budget. A
retry uploads again rather than resuming the job. An account upload limit
(`video-upload-limit`, with the server's `detail`) is retryable right away and
keeps the retained compression; any cooldown is the UI's call.

**Captions** upload separately from the video, so editing them never cancels or
restarts compression, upload, or processing. Editable captions are
`{lang, content}`. Each committed caption uploads as soon as it is set, as a
`text/vtt` blob, and its `captionUploads` entry records the exact `lang` and
`content` it was uploaded from. `setVideoCaptions` keeps entries whose contents
still match, cancels uploads for contents that are gone, and starts the rest.
A result that no longer matches a current caption is ignored, so cancelling a
superseded upload is only an optimization. Readiness is derived, never stored:
`getCaptionsReadiness` (`store/captions.ts`) is ready only when
every current caption has a matching uploaded entry. The planner refuses a video
unless its own upload and every caption are ready (`attachment-not-ready`), or
with `media-failed` if either failed. A caption failure (`caption-failed`, or
`network`) belongs to that caption alone: `retryMediaUpload` retries failed
captions without touching an uploaded video, and removing a failed caption
leaves the others ready. `setVideoCaptions` trims languages and rejects a blank
or duplicate one with `{ok: false, code}`, changing nothing.

`prepared` is display and planning metadata, not what a retry reuses. It carries
no multipart controllers, web buffers, or output URI. For a video, `size` and
`mimeType` describe the compressed output, but `width`, `height`, and
`aspectRatio` are the source's display dimensions, because `CompressedVideo`
carries none for the output. The planner rounds them to integers and omits the
embed's `aspectRatio` if either rounds to zero.

**Video telemetry** reuses `createVideoTelemetry` and the existing composer's
`video:upload:*` funnel, so legacy and new composer data stay comparable.
Each attempt that compresses gets its own telemetry and `uploadId`, created
after source preparation. A retry that reuses a retained compression result is
a new attempt (`picked`, `restarted`) with no compression events. Cancelled
work records no failure. Abandonment ends the trace through its signal; a
silent cancel (a teardown) ends it with `cancelled()`, which emits no event.
Events the store adds:

- `prepareFailed`: copying a restored Android video or reading source metadata
  failed. Carries the error class only, since messages can carry local paths.
- `validationFailed`: the source was rejected after `picked`.
- `restarted`: a retry began a new attempt, with `previousUploadId`.
- `captionsFailed`: a caption upload failed. It reports through the video's
  latest telemetry, if any, and a caption retry starts no new video funnel.
- `abandoned` carries `reason`: `'removed'` when the user removes the video, its
  attachment, or its post, `'closed'` from `destroy()`.
- `published` comes from `store.reportPublished({plan})`, which passes through
  to the upload service. The service keeps each uploaded video's telemetry in a
  `WeakMap` keyed by its blob and matches the blobs the plan embeds, so each
  video reports once and later edits cannot misattribute a publication. It
  still works after `destroy()`.
- `composer:publish:uncertain` comes from
  `store.reportPublishUncertain({plan, cause})`, for a write that failed after
  dispatch and may have committed. Those videos stay publishable for a later
  reconciliation.

### Media sources and worker preparation

Callers pass the metadata a source already has and nothing more: a URI with
optional dimensions, MIME type, duration (video, in milliseconds), and
`fileSize`. Nobody probes before `addMedia` or building initial state, and
nobody fabricates a default MIME type or dimensions. Sources:

- Picker assets (native file URIs; web data URIs for images, blob URLs plus the
  picker `File` for videos). Map every useful field, including `fileSize`.
- Composer intents (`videoUri` with dimensions only). The worker probes for the
  MIME type and duration.
- Pasted and dropped media via `pastedMediaToInput({source})`: native pasted
  file URIs and web data URIs. Pass all pasted items to one `addMedia` call so
  selection limits apply. Classification matches the existing composer: web GIF
  files use the video pipeline, native treats a pasted GIF as a still image, and
  data URI video is rejected on native. No composer text input is wired to it
  yet, and the tester exposes only the picker.
- Restored drafts via `draftToInitialState`: the loaded URI, the MIME type
  recorded in a video's local ref (`image/gif` for animated GIFs; legacy refs
  fall back to `video/mp4`), alt text, captions, and `localRefPath`. Drafts
  store no dimensions, duration, or size.
- Every image and video input has a URI. The store never creates or revokes
  object URLs; the caller that made one owns it. Restored object URLs must stay
  readable for the store's lifetime, because a retry reads the source again.

Workers own preparation (`store/uploads/prepareMediaSource.ts`). They use known
values first, then cheap sources (a web `File`'s type and size, a data URI's
type, a recognized extension, a native file stat), and run a metadata helper
only for values still missing:

- Images read dimensions with the platform image loader only when unknown. The
  compressor receives the original URI and always re-encodes to JPEG.
- Non-GIF video uses the shared video metadata helper only when MIME type,
  dimensions, or duration is missing, passing a URI on native and a `File` on
  web. A web URI-only source is fetched into a `File` only when it must be
  probed or its type is unknown, and that `File` is handed to the compressor
  rather than fetched again.
- GIF files (known type, `File` type, data URI, or `.gif` extension) never reach
  the video metadata helper, which never settles on iOS for a file without a
  video track. A source with no type information is treated as video, as the
  existing composer does.

Restored Android draft videos (items with a `localRefPath`) are read through a
simple-named cache copy (`store/uploads/copyVideoToCache.ts`), because draft
storage double-encodes file names in a way the native metadata helper and
compressor cannot read. GIFs take the same copy. Each attempt owns its copy and
releases it when the attempt settles, unless a validated pass-through result
aliases it; then the retained compression entry releases it (below). The item
keeps its original URI and local ref, so draft data never points at the copy.

Prepared values reach the store through `attempt.setSourceMetadata` before source
validation. The store only fills fields the item did not know, publishes nothing
when nothing is new, and does not dirty the composition. Items never change
source except through `replaceImageSource`, so retries and reorders reuse the
metadata.

#### Replacing an image source

`replaceImageSource(postId, mediaId, source)` swaps an image's source for an
editor's output, such as a crop. Crop rectangles and editor state live outside
the store; an editor crops from `item.original ?? item`.

- The first replace keeps the previous source on the item as `original`
  (`PostMediaImageSource`). Later replaces overwrite only the current source.
  `replaceImageSource(postId, mediaId, undefined)` resets to `original`, which is
  then dropped. Passing the original's own URI is a reset.
- Every current-source field is overwritten, and any the new source omits becomes
  unknown for the worker to resolve again. Alt text, id, and position are
  untouched. `localRefPath` follows the bytes it describes: an edit moves it
  onto `original` and a reset brings it back, so a draft save never reuses the
  unedited file for edited bytes.
- The running task is cancelled and its late results dropped. `prepared` and any
  uploaded blob are cleared, the upload returns to `pending`, and a new attempt
  starts, so a publish never uses pre-edit bytes. The composition becomes dirty.
- It returns `{supersededUri}` when an earlier edited source was discarded, `{}`
  when nothing changed (same URI, or resetting an unedited item), and `undefined`
  when the item is not a live image. The store never deletes or revokes
  `supersededUri` or `original`; the caller that created an edited file or
  object URL owns its cleanup.
- Drafts do not store `original`, so editing a restored image crops the
  already-edited file.

#### Retained compression output

The compressed video output is retained in a private runtime cache owned by the
media upload service (`store/uploads/service.ts`), keyed by media ID, never in
`ThreadState`. Only a completed compression that passed output validation is
kept (URI, MIME type, size, passthrough reason, web `bytes`). A retry after an
upload failure leases it and uploads without copying, probing, or compressing.
Native output is first checked with the injected `getFileSize`; if the file is
gone or its size changed, the entry is dropped and the attempt compresses once.
The entry is retired when the item or its post is removed, the store is
destroyed, a non-retryable failure occurs, or the processed video blob
supersedes it. Cleanup waits for attempts still reading the output, so removal
never deletes a file a non-abortable step is using.

#### Resource ownership

Each store-visible resource has one owner and a last reader. Cleanup is
deterministic and tested through injected release dependencies.

| Resource                                               | Owner                            | Released                                                                                         |
| ------------------------------------------------------ | -------------------------------- | ------------------------------------------------------------------------------------------------ |
| Source URI/`File`, `original`, `supersededUri`, drafts | The caller or draft storage      | Never by the store                                                                               |
| Web metadata probe URL                                 | The production metadata adapter  | Right after the scalars are extracted (`releaseVideoProbeUri`)                                   |
| Selected image compression output                      | The image worker                 | Once, after the upload (or a cancelled/failed attempt) settles                                   |
| Native encoded video output (file)                     | The worker, then retained entry  | By the worker if never retained; otherwise with the entry after its last reader                  |
| Android readable copy                                  | The attempt, then retained entry | With the attempt, or with the entry when the result aliases it                                   |
| Video telemetry and `videoUploadIds`                   | The upload service               | `videoUploadIds` on removal/teardown; telemetry (`publishableVideos`) outlives removal for plans |

- The shared web `getVideoMetadata` returns a new object URL per probe.
  `createScalarVideoMetadata` (wired in `store/uploads/dependencies.ts`) returns
  only scalars and revokes that URL; native returns the source URI, which is
  never released.
- `compressImage` always writes a new file (native) or object URL (web) for the
  output it selects. The worker calls the required
  `releaseCompressedImage({uri})` dependency once for that output, after its
  last reader settles, including for a late result of a cancelled attempt.
  Native deletes the file with `safeDelete`; web revokes the URL.
- The shared compressor tries qualities in memory (the native module on iOS
  and Android, a canvas on web) and writes only the selected output, so there
  are no intermediate files or URLs to release.
- Only a video result with no `passthroughReason` and no `bytes` is a new file.
  Pass-through, GIF, and web output alias the source, the Android copy, or
  memory, and are never deleted (`releaseCompressedVideo` is a no-op on web).
- The worker passes `createVideoTelemetry` a scalar asset, never the source
  `File`/`Blob`, since the telemetry object is retained.
- Cleanup errors, sync or async, are swallowed and never change an upload's
  outcome.

### Adapter fidelity

Both adapters return `ThreadStoreInitialState`. Neither constructs a store,
dispatches corrective edit actions, loads/saves/deletes draft files, resolves
remote views, reads media, or starts uploads; the upload workers prepare every
source. Runtime IDs, task state, revisions, moderation objects,
and shell callbacks do not belong in normalized content. Web picker `Blob` input
is a runtime source convenience, not a persisted draft representation. Inbound
video captions are normalized when media is built: languages are trimmed, and
captions with a blank language or a repeated language (first wins) are dropped.

`composerOptsToInitialState({composerOpts, ...options})`:

- Preserves initial text, Unicode, and whitespace; nonempty explicit text takes
  precedence over mention-generated text.
- Detects at most one record and one media URL from initial facets. Explicit
  quote/local media wins over detected candidates; explicit image plus video is
  rejected. A quote can coexist with images, video, or an external card.
- A short link that wins the card suggestion becomes the pending link instead
  of filling the media slot. With explicit media, the first short link still
  becomes the pending link, since it can land as a record. With both slots
  already filled there is no pending link, since nothing could land.
- Quote precedence is `quote` (a resolved view), then `quoteUri` (an
  AT-URI, converted to its bsky.app URL like the existing composer does,
  because the link resolver only reads app URLs; the store resolves it as an
  unresolved `{kind: 'link'}` record), then a post URL detected in the text.
  A `quoteUri` that isn't a post AT-URI with a record key is dropped. A quote
  that cannot be resolved stays in the record slot as an error card; it is not
  dropped with a toast like the legacy composer did.
- Rejects an `editPost` intent with `unsupported-edit`, so an edit never
  silently becomes a new post. Editing lives in `src/features/editPost`, and
  the shell routes edit intents to its `EditPostComposer`.
- Preserves a supplied quote strong ref/view without refetching. Image order,
  dimensions, and alt text survive. An intent video keeps its URI and
  dimensions; the worker resolves MIME type and duration.
- Leaves `openGallery`, `onPost`, `onPostSuccess`, logging context, close
  behavior, and auth/block checks with the shell caller. The store refuses
  quotes of blocked authors itself (`quote-author-blocked`).
- Retains a moderation-free reply parent preview (URI/CID, text, languages,
  author, optional embed). It does not fabricate a thread root or infer a reply
  from an embedded quote. New-composition gate defaults come from the caller's
  `postInteractionSettings`.

`draftToInitialState({draftId, draft, loadedMedia, ...options})`:

- Preserves post order, text, and self-labels, applies top-level `draft.langs`
  to each post, and starts with the draft ID and `isDirty: false`.
- Uses saved gate fields rather than account defaults. Absent fields mean
  protocol defaults; unknown typed gate rules stay intact.
- Reads legacy `embedImages` before `embedGallery` items, without deduplicating
  refs or copying source files, and looks up `localRef.path` in the caller's
  media map. The combined ten-image limit applies.
- Restores video source, local ref, alt text, and caption content, taking the
  MIME type from the MIME-in-local-ref convention.
- Recognizes Tenor/Klipy GIF URL conventions, including dimensions and custom
  alt text, without turning arbitrary `.gif` URLs into provider GIFs. Other
  external URLs become record/media candidates by recognized URL kind, and a
  short link becomes the pending link. A short link can sit beside images or
  video, but still conflicts with another card URL or a GIF. With both slots
  already filled the short link is dropped, since nothing could land.
- Classifies strong refs by AT-URI collection (post/feed/list/starter pack);
  known refs are not fetched again.
- Throws `ComposerAdapterError` for missing loaded media, overflow, conflicting
  slots, unsupported records/gallery entries/labels, or other lossy conversion,
  so a rich draft never silently becomes a text-only restoration. Unreadable
  media is not an adapter error: the item is restored and its upload fails
  retryably in the worker, keeping its local ref.

Supplied resolved attachment views are trusted for the session. Resolve missing
data only; do not force-refresh before publication. If a reference becomes
invalid, surface the operation's failure rather than silently changing content.

### Planner and writer invariants

- The planner captures published snapshot references before awaiting and never
  consults live state later. Pending or failed work returns structured errors.
  Caller tokens suppress stale plan results; the tester marks a result stale by
  snapshot identity.
- All-empty compositions are rejected. Trailing empty posts are dropped;
  skipping non-trailing empty posts requires `skipEmptyPostsConfirmed`.
  Tags-only and attachment-only posts are not empty. `requireAltText` is caller
  policy (normally from preferences), not a lexicon constraint.
- Text goes through the shared rich-text preparation (authoritative mention
  facets, invalid-mention stripping, newline cleanup, shortened URLs, final
  grapheme validation). A post over `MAX_GRAPHEME_LENGTH` graphemes after
  link shortening fails with `text-too-long` (caller-fixable, not reported to
  `onError`) before any embed work. Explicit tags are kept separately and
  validated against their generated-lexicon limits.
- Record keys come from `TID.next`; `__createRkey` is a test-only seam. Keys must
  be valid TIDs, unique within a plan. CIDs and final AT URIs are computed so each
  post replies to its predecessor while retaining the original root. External
  reply roots and parent refs come from AppView, not the preview.
- Embeds: images for 1-4, gallery for 5-10, video with caption blobs,
  external/GIF/chat-invite cards, records, or record-with-media. Custom GIF alt
  text is preserved. Card/GIF thumbnail uploads are allowed during planning;
  post and gate writes are not. The GIF is resolved again on every plan, so
  its fresh thumbnail belongs to that plan and is released through
  `releaseGifThumbnail` once its upload settles, success or failure. Card
  thumbnails belong to the store and are never released by the planner.
- A threadgate is emitted for the first planned post when allow rules are
  defined, including `[]`, and not when everyone may reply. Replies never get
  one, since a threadgate only applies to a thread's root post. A postgate is
  emitted for every planned post, replies included, when shared embedding rules
  are nonempty. Gates reuse
  their post's rkey in a different collection and its final URI and time.
- Each generated record and the whole `applyWrites` input are validated. The
  plan returns full planned records and refs, and nothing automatically logs
  record contents, local paths, captions, credentials, views, or raw exceptions.
  The redacted structural summary is a DebugComposer helper
  ([`summarizeThreadPlan.ts`](../../view/screens/DebugComposer/summarizeThreadPlan.ts)),
  not part of the planner.
- The writer requires a successful plan, a matching authenticated DID/repo, and
  `validate: true`; a signed-out client fails as `WritePreconditionError`.
  It sends one unchanged request and returns ordered URIs. A 4xx refusal
  other than 408/499 throws `WriteRejectedError` (nothing committed, safe to
  retry). Any other failure after dispatch, including a transport abort or a
  408/499 timeout, rethrows the SDK error exactly and requires
  reconciliation; there is no automatic retry.
- Publishing is always an explicit caller operation, never a side effect of
  editing, planning, or saving a draft.
- Planner no-write tests run at the real dependency boundary, not against a mock
  of the whole planner. Writer tests assert the exact request and no second call
  on failure.

### Error reporting and React integration traps

`ComposerOnError(event, cause?)` is optional and synchronous. Structural events
carry a source, stable code, kind (`validation`, `operational`, `unexpected`),
local post/media IDs where applicable, and recovery (`retry`, `edit`,
`reconcile`, `none`). The untrusted diagnostic cause is a separate argument.

- Register the policy before initialization and eager work. Adapters can receive
  the policy before a store exists; later operations use `store.reportError`.
  Report at one owning boundary, not again when catching its rejection.
- Report accepted failures once per attempt, not on renders, progress, or reads
  of an already failed snapshot. A newly failed retry is a new report. Ignore
  cancelled, stale, and destroyed work, except dispatched write failures whose
  outcome may be uncertain. Supersedable callers guard their attempt/session
  tokens.
- Callback exceptions cannot replace operation outcomes, interrupt cleanup, or
  recursively produce reporting failures. State, results, and rejections remain
  the authority; this is not a replacement error channel.
- Ordinary planner preflight and record-validation errors remain local results.
  Unexpected planner causes are retained non-enumerably, outside serialized
  results. URI state holds a safe fallback/code rather than raw exception
  messages, and UI translates stable codes. Do not forward every validation
  result to crash reporting or a global toast.
- Reset, account replacement, and unmount retire old stores and invalidate async
  scenario/plan work. Deferred scenario stores must be destroyed, not orphaned.
- Native dialogs can portal into a separate root outside the screen provider.
  Store-reading dialog content must re-provide its owning `ThreadStore` inside
  `Dialog.Outer` (covered by
  `src/view/screens/DebugComposer/__tests__/dialogPortalContext.test.tsx`). The
  shared gate dialog stays mounted so its control is attached before the first
  open.
- Text inputs use `defaultValue` and mirror changes into the store; replacing
  the session remounts them by key. `__internalActions` is a test seam, not a UI
  API.
- Pass `i18n` (from `useLingui()`) to the message helpers. Passing a Lingui
  tagged-template macro binding into an ordinary helper breaks the text.
- Synthetic draft fixtures must not contain network-bearing GIF/card URLs that
  real workers could fetch. Use local test doubles for those cases.

### Deferred draft design

Not implemented. Inbound conversion exists: `draftToInitialState()` turns
already-loaded draft data into initial state and the upload workers prepare
restored media. Draft storage loading and production draft UI are not wired.
Re-audit the draft schema before implementing outbound persistence.

- **Codec:** a UI-free serializer returning draft data and a local-media
  manifest, reusing the authenticated draft endpoints and native/web storage. Do
  not convert to legacy `ComposerState` just to call its save hook. Restore only
  through `draftToInitialState()` and the constructor. Write `embedGallery` for
  images while reading both draft image shapes.
- **Schema gaps:** the draft schema lacks explicit tags and reply targets and has
  only thread-wide languages; external previews persist as URLs. Prefer proper
  schema/API support, never hand-edited generated lexicons or invented wire
  fields. Until then, return a specific representability error instead of
  discarding content or flattening languages. A local sidecar needs an explicit
  decision, since it gives the same remote draft different meaning per device.
- **Media:** saving must not require successful uploads if a usable local source
  exists. Persist editable bytes, not upload status/functions, multipart
  sessions, temporary URLs, or plans/keys. Do not overwrite a ref still needed
  by an older draft or another owner. A transient `File`/blob URL in state is
  not proof of persistence. Report missing or other-device media instead of
  silently dropping it.
- **Save sequencing:** capture an immutable snapshot and content revision;
  check representability; stage new media non-destructively; save remotely;
  adopt the draft ID and saved revision only after both succeed; then clean up
  only refs proven unneeded. The legacy hook saves remotely before copying local
  media; do not inherit that ordering. Failed or ambiguous saves must retain
  media required by either the old or possibly updated draft, and never repeat
  an uncertain create.
- **Concurrent edits:** serialize saves per session. A successful save adopts
  its draft ID but must not clear newer edits, so compare a content revision,
  not snapshot identity (upload progress also changes snapshots). Retired
  sessions and account changes must not apply acknowledgements to a replacement
  store.
- **Scope:** simple tester Save/Open controls; production UI and explicit
  publication behavior unchanged.

## Verification

```sh
pnpm test src/components/ComposerV2 src/view/screens/DebugComposer --watchman=false --runInBand
pnpm typecheck
pnpm lint
pnpm prettier
```

Shared video changes also need
`pnpm test src/lib/media/video --watchman=false --runInBand`.
