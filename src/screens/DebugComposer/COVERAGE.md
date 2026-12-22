# Debug composer - capability coverage

Developer tester at Settings > Developer options > Debug Composer
(`/sys/debug-composer`, or `bluesky://sys/debug-composer` on native). It needs
developer mode (or a dev build) and a signed-in account. It drives the real
store, adapters, workers, and planner, so it is not a sandbox: media uploads
are real, and **Plan records** builds and validates records without writing
them. Publishing is a separate opt-in action that writes to your account and
locks after any attempt except a rejected one, until Reset, a scenario switch,
or an account change. **Save draft** writes a real draft to your account and
its media to this device's draft storage.

Test IDs share the prefix `debugComposer`, omitted below. `{postId}`,
`{mediaId}`, `{index}`, and `{i}` are runtime values. Files are in this
directory; the control components are in `components/`, except `planner.ts` and
`writer.ts`, which live in
[`src/features/composer/`](../../features/composer/).

Coverage values:

- `unit`: Jest tests in this repo.
- `manual iOS`: iOS simulator runs of editing, dialogs, no-write planning,
  reset, and scenarios. The latest pass (iPhone 17 Pro, iOS 26.3) covered the
  redesigned tester: short links (empty slot and yielding to a quote), quote
  and reply scenarios, images with alt text and the alt-text preflight, video
  with captions, GIFs, text + link, multi-post, mention, and planning
  `record`, `recordWithMedia`, `video`, and `external` embeds.
- `manual web`: Chrome runs of text/facets, link cards, images, video, the GIF
  picker, multi-post gates, reply/quote, scenarios, reset, the caption editor
  and caption upload, plan summary wording, and the default post language. The
  latest pass repeated short links, quote yielding, images, video with a
  caption, and GIFs on the redesigned tester, then covered self labels
  clearing with the media slot, re-adding the same URL, caption failure and
  retry (offline), caption edits mid-upload (the video kept its progress), the
  stale record fetch guard (Slow 3G), and publishing to a test account: a
  published post and an uncertain (offline) write both lock publishing until
  Reset, and a plan captured while a short link was still resolving published
  without it. Published single, thread + threadgate + image, and
  quote + video + caption sets, then deleted them. The drafts pass saved and
  reopened a four-post thread (languages, topic, gates, link card, quote, GIF),
  images with alt text and a self label, a captioned video, and a video saved
  mid-upload, matching the planned records; it also checked the reply and
  1,000-grapheme rejections, opening drafts whose media is on another device
  (without that media), and restored quotes of a post with quoting disabled
  and of a blocked author.
- `manual Android`: a physical device pass (Android 15) repeating the latest
  iOS flows: short links (empty slot and yielding to a quote), quote and reply
  scenarios, images with alt text and the alt-text preflight, video with a
  caption, GIFs, text + link, multi-post with a threadgate, and mention, plus
  publishing a GIF post to a test account. The drafts pass saved a compressed
  video and an image, updated the draft in place without recopying media,
  restored a thread saved on web, opened a draft with web-only media without
  it, saved a video mid-compression as its original, and deleted drafts with
  their files.
- `none`: not covered. Manual coverage is by area, not per control.

## Sessions and scenarios

| Control / feature                                                       | File                                         | Test IDs                                                                                                | Coverage                                                     |
| ----------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Session creation, reset, account change, unmount, stale scenario builds | `useTesterSession.ts`                        | `-reset`                                                                                                | unit, manual iOS, manual web                                 |
| Scenarios: empty, text + link, multi-post, mention, draft fixture       | `scenarios.ts`, `SessionControls.tsx`        | `-scenario-empty`, `-scenario-text`, `-scenario-thread`, `-scenario-mention`, `-scenario-draft-fixture` | unit (draft fixture), manual iOS, manual web, manual Android |
| Scenario: reply / quote from a real fetched post                        | `SessionControls.tsx`, `scenarios.ts`        | `-scenario-reply-quote`, `-post-url-input`, `-post-url-reply`, `-post-url-quote`                        | unit, manual iOS, manual web, manual Android                 |
| Scenario: initial media from the picker                                 | `SessionControls.tsx`, `scenarios.ts`        | `-scenario-media-picker`                                                                                | unit, manual web, manual Android                             |
| Scenario build failure message (typed, static)                          | `useTesterSession.ts`, `SessionControls.tsx` | `-scenario-error`                                                                                       | unit, manual iOS, manual web, manual Android                 |

## Drafts

| Control / feature                                                   | File                                       | Test IDs                                 | Coverage                         |
| ------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------- | -------------------------------- |
| Save the session as a new draft or update the open one; status line | `DraftControls.tsx`, `createDraftSaver.ts` | `-drafts-save`, `-drafts-status`         | unit, manual web, manual Android |
| List, open, and delete the account's drafts (except the open one)   | `DraftControls.tsx`, `useTesterSession.ts` | `-draft-{id}-open`, `-draft-{id}-delete` | manual web, manual Android       |

## Editing

| Control / feature                             | File                                                 | Test IDs                                                                                   | Coverage                                     |
| --------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------- |
| Text with grapheme/limit feedback             | `PostCard.tsx`                                       | `-post-{postId}-text`                                                                      | manual iOS, manual web, manual Android       |
| Languages (up to 3), self labels              | `PostCard.tsx`                                       | `-post-{postId}-langs`, `-post-{postId}-labels`                                            | manual iOS, manual web                       |
| Default language on new posts                 | `useTesterSession.ts`                                | none                                                                                       | unit, manual web                             |
| Explicit tags (comma-separated input)         | `PostCard.tsx`, `parseTagsInput.ts`                  | `-post-{postId}-tags`                                                                      | manual iOS                                   |
| Topic (free-text display value)               | `PostCard.tsx`                                       | `-post-{postId}-topic`                                                                     | unit                                         |
| Add, remove, reorder posts                    | `PostCard.tsx`, `DebugComposer.tsx`                  | `-add-post`, `-post-{postId}-remove`, `-post-{postId}-move-up`, `-post-{postId}-move-down` | unit, manual iOS                             |
| URL attachments (typed facets, attach dialog) | `PostCard.tsx`, `RecordAttachControls.tsx`           | `-post-{postId}-attach-url`, `-attach-url-input`, `-attach-url-resolve`                    | unit, manual web                             |
| Short link resolving (pending link)           | `AttachmentControls.tsx`, `PostCard.tsx`             | `-post-{postId}-pending-link`                                                              | unit, manual iOS, manual web, manual Android |
| Record attachment from a fetched post         | `RecordAttachControls.tsx`, `AttachmentControls.tsx` | `-attach-url-fetch-record`, `-post-{postId}-record`, `-post-{postId}-record-retry`         | unit, manual web                             |
| Remove record / media attachment              | `AttachmentControls.tsx`                             | `-post-{postId}-remove-record`, `-post-{postId}-remove-media`                              | unit, manual iOS, manual web, manual Android |
| Reply target display                          | `DebugComposer.tsx`                                  | `-reply-target`                                                                            | manual web                                   |

## Media and workers

| Control / feature                                         | File                                          | Test IDs                                                                                                                         | Coverage                                     |
| --------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Media picker (images up to 10, video)                     | `PostCard.tsx`                                | `-post-{postId}-media-picker`                                                                                                    | manual iOS, manual web, manual Android       |
| GIF picker                                                | `PostCard.tsx`                                | `-post-{postId}-gif`                                                                                                             | manual iOS, manual web, manual Android       |
| External cards / chat invites via URL resolution          | `AttachmentControls.tsx`                      | `-post-{postId}-external-fields`                                                                                                 | unit, manual web                             |
| Upload phase and progress display                         | `AttachmentControls.tsx`                      | `-post-{postId}-media`, `-media-{mediaId}`                                                                                       | manual iOS, manual web, manual Android       |
| Retry (per item, all failed) and terminal failure display | `AttachmentControls.tsx`, `DebugComposer.tsx` | `-media-{mediaId}-retry`, `-post-{postId}-media-retry`, `-retry-all`                                                             | unit                                         |
| Record and media retry (`retryAttachment`)                | `AttachmentControls.tsx`                      | `-post-{postId}-record-retry`, `-post-{postId}-media-retry`                                                                      | unit                                         |
| Unreadable image / GIF failure copy                       | `AttachmentControls.tsx`                      | `-media-{mediaId}`                                                                                                               | unit, manual web                             |
| Alt text editing                                          | `AttachmentControls.tsx`                      | `-media-{mediaId}-alt`, `-alt-input`, `-alt-save`                                                                                | manual iOS, manual Android                   |
| Video captions editing (`setVideoCaptions`)               | `AttachmentControls.tsx`                      | `-media-{mediaId}-captions`, `-caption-{i}-lang`, `-caption-{i}-content`, `-caption-{i}-remove`, `-caption-add`, `-caption-save` | unit, manual iOS, manual web, manual Android |
| Caption upload status and retry                           | `AttachmentControls.tsx`                      | `-media-{mediaId}-caption-{i}-status`, `-caption-{i}-retry`                                                                      | unit, manual iOS, manual web, manual Android |
| Capacity display                                          | `PostCard.tsx`                                | none                                                                                                                             | manual iOS, manual web, manual Android       |
| Removal / reset while uploads run                         | store, `useTesterSession.ts`                  | `-media-{mediaId}-remove`, `-reset`                                                                                              | unit                                         |

## Gates

| Control / feature                                         | File               | Test IDs                 | Coverage               |
| --------------------------------------------------------- | ------------------ | ------------------------ | ---------------------- |
| Threadgate and postgate via the shared interaction dialog | `GateControls.tsx` | `-gates-open`            | manual iOS, manual web |
| Unknown rules preserved on edits, explicit discard        | `gateRules.ts`     | `-gates-discard-unknown` | unit                   |

## Planning and publishing

| Control / feature                                                               | File                                                | Test IDs                                                                                                 | Coverage                                     |
| ------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| No-write plan with busy/success/failure states                                  | `PlanSection.tsx`, `usePlanRunner.ts`               | `-plan`, `-plan-result`, `-plan-error`, `-plan-clear`                                                    | unit, manual iOS, manual web, manual Android |
| Redacted structural summary and expandable structure view                       | `PlanSection.tsx`, `summarizeThreadPlan.ts`         | `-plan-structure-toggle`, `-plan-structure`, `-plan-post-{index}-structure`                              | unit, manual iOS                             |
| Plan summary line with singular/plural counts                                   | `PlanSection.tsx`                                   | `-plan-result`                                                                                           | manual web                                   |
| Full planned records as expandable, selectable JSON                             | `PlanSection.tsx`                                   | `-plan-records-toggle`, `-plan-records`                                                                  | unit, manual iOS                             |
| Static error hints per code, including `text-too-long`                          | `PlanSection.tsx`, `copy.ts`                        | `-plan-error`                                                                                            | unit, manual iOS, manual Android             |
| Stale marking after edits; cleared on reset, session, account change            | `usePlanRunner.ts`                                  | `-plan-stale`                                                                                            | unit, manual iOS                             |
| Empty-post confirmation re-plan                                                 | `PlanSection.tsx`, `usePlanRunner.ts`               | `-plan-confirm-skip`                                                                                     | unit                                         |
| Required-alt-text toggle; a change marks the plan stale                         | `DebugComposer.tsx`, `usePlanRunner.ts`             | none                                                                                                     | unit, manual iOS, manual Android             |
| Publish checkbox, publish lock (rejections unlock), retained plan, planned URIs | `DebugComposer.tsx`, `PlanSection.tsx`, `writer.ts` | `-publish-controls`, `-publish-enable`, `-publish-gates`, `-publish`, `-publish-status`, `-publish-uris` | unit, manual web, manual Android             |

## Diagnostics

| Control / feature                     | File               | Test IDs                           | Coverage |
| ------------------------------------- | ------------------ | ---------------------------------- | -------- |
| Redacted state summary                | `StateSummary.tsx` | `-summary-toggle`, `-summary-dump` | none     |
| Gate summary and plan error hint copy | `copy.ts`          | none                               | none     |

## Tester notes

- Text inputs are mostly uncontrolled (`defaultValue`) and mirror changes into
  the store; replacing the session remounts them by key. The caption content
  input is controlled on purpose (see its comment in `AttachmentControls.tsx`).
- Native dialogs can portal outside the screen's `ThreadStoreProvider`, so
  store-reading dialog content re-provides its store inside `Dialog.Outer`
  (`__tests__/dialogPortalContext.test.tsx`). The gate dialog stays mounted so
  its control is attached before the first open.
- A shown plan is stale once the store publishes a new snapshot (any edit,
  including upload progress) or the alt-text preflight changes. Reset, a
  session switch, or an account change clears it, and an in-flight plan for an
  older session is discarded (`usePlanRunner.ts`).
- Reset, account changes, and unmount destroy the old store. A scenario build
  that finishes after a newer request or unmount is dropped before it creates
  a store, so no store is left without an owner (`useTesterSession.ts`).
- Synthetic draft fixtures must not contain network-bearing GIF or card URLs,
  since real workers would fetch them (`scenarios.ts`).

## Not covered

- Android controls outside the flows listed under `manual Android`.
- Caption content validation: captions upload as plain blobs, so invalid
  WebVTT uploads and plans without complaint.
- Paste and drag-and-drop media input (adapter and store tests only; no
  composer text input is wired to it).
- The signed-out publish error: the tester renders only for a signed-in
  account, so the writer's missing-DID precondition is unit-tested only.
- A rejected (4xx) write unlocking publish by hand: no realistic plan gets a
  definite rejection, so that path is unit-tested only.
