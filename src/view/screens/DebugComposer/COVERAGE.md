# Debug composer - capability coverage

Developer tester at Settings > Developer options > Debug Composer
(`/sys/debug-composer`, or `bluesky://sys/debug-composer` on native). It needs
developer mode (or a dev build) and a signed-in account. It drives the real
store, adapters, workers, and planner, so it is not a sandbox: media uploads
are real, and **Plan records** builds and validates records without writing
them. Publishing is a separate opt-in action that writes to your account and
locks after any attempt except a rejected one, until Reset, a scenario switch,
or an account change. Nothing is saved as a draft.

Test IDs share the prefix `debugComposer`, omitted below. `{postId}`,
`{mediaId}`, `{index}`, and `{i}` are runtime values. Files are in this
directory; the control components are in `components/`, except `planner.ts` and
`writer.ts`, which live in
[`src/components/ComposerV2/`](../../../components/ComposerV2/).

Coverage values:

- `unit`: Jest tests in this repo.
- `manual iOS`: the iOS simulator smoke of editing, dialogs, no-write planning,
  reset, and scenarios.
- `manual web`: Chrome runs of text/facets, link cards, images, video, the GIF
  picker, multi-post gates, reply/quote, scenarios, reset, the caption editor
  and caption upload, plan summary wording, and the default post language.
- `none`: not covered. Manual coverage is by area, not per control.

Manual coverage below predates the tester redesign; it does not verify the
redesigned layout or its status indicators.

## Sessions and scenarios

| Control / feature                                                       | File                                         | Test IDs                                                                                                | Coverage                                     |
| ----------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Session creation, reset, account change, unmount, stale scenario builds | `useTesterSession.ts`                        | `-reset`                                                                                                | unit, manual iOS, manual web                 |
| Scenarios: empty, text + link, multi-post, mention, draft fixture       | `scenarios.ts`, `SessionControls.tsx`        | `-scenario-empty`, `-scenario-text`, `-scenario-thread`, `-scenario-mention`, `-scenario-draft-fixture` | unit (draft fixture), manual iOS, manual web |
| Scenario: reply / quote from a real fetched post                        | `SessionControls.tsx`, `scenarios.ts`        | `-scenario-reply-quote`, `-post-url-input`, `-post-url-reply`, `-post-url-quote`                        | unit, manual web                             |
| Scenario: initial media from the picker                                 | `SessionControls.tsx`, `scenarios.ts`        | `-scenario-media-picker`                                                                                | unit                                         |
| Scenario build failure message (typed, static)                          | `useTesterSession.ts`, `SessionControls.tsx` | `-scenario-error`                                                                                       | unit                                         |

## Editing

| Control / feature                             | File                                                 | Test IDs                                                                                   | Coverage               |
| --------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------- |
| Text with grapheme/limit feedback             | `PostCard.tsx`                                       | `-post-{postId}-text`                                                                      | manual iOS, manual web |
| Languages (up to 3), self labels              | `PostCard.tsx`                                       | `-post-{postId}-langs`, `-post-{postId}-labels`                                            | manual iOS             |
| Default language on new posts                 | `useTesterSession.ts`                                | none                                                                                       | unit, manual web       |
| Explicit tags (comma-separated input)         | `PostCard.tsx`, `parseTagsInput.ts`                  | `-post-{postId}-tags`                                                                      | manual iOS             |
| Add, remove, reorder posts                    | `PostCard.tsx`, `DebugComposer.tsx`                  | `-add-post`, `-post-{postId}-remove`, `-post-{postId}-move-up`, `-post-{postId}-move-down` | unit, manual iOS       |
| URL attachments (typed facets, attach dialog) | `PostCard.tsx`, `RecordAttachControls.tsx`           | `-post-{postId}-attach-url`, `-attach-url-input`, `-attach-url-resolve`                    | unit, manual web       |
| Short link resolving (pending link)           | `AttachmentControls.tsx`, `PostCard.tsx`             | `-post-{postId}-pending-link`                                                              | unit                   |
| Record attachment from a fetched post         | `RecordAttachControls.tsx`, `AttachmentControls.tsx` | `-attach-url-fetch-record`, `-post-{postId}-record`, `-post-{postId}-record-retry`         | unit                   |
| Remove record / media attachment              | `AttachmentControls.tsx`                             | `-post-{postId}-remove-record`, `-post-{postId}-remove-media`                              | unit                   |
| Reply target display                          | `DebugComposer.tsx`                                  | `-reply-target`                                                                            | manual web             |

## Media and workers

| Control / feature                                         | File                                          | Test IDs                                                                                                                         | Coverage                     |
| --------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Media picker (images up to 10, video)                     | `PostCard.tsx`                                | `-post-{postId}-media-picker`                                                                                                    | manual web                   |
| GIF picker                                                | `PostCard.tsx`                                | `-post-{postId}-gif`                                                                                                             | manual web                   |
| External cards / chat invites via URL resolution          | `AttachmentControls.tsx`                      | `-post-{postId}-external-fields`                                                                                                 | unit, manual web             |
| Upload phase and progress display                         | `AttachmentControls.tsx`                      | `-post-{postId}-media`, `-media-{mediaId}`                                                                                       | manual web                   |
| Retry (per item, all failed) and terminal failure display | `AttachmentControls.tsx`, `DebugComposer.tsx` | `-media-{mediaId}-retry`, `-post-{postId}-media-retry`, `-retry-all`                                                             | unit                         |
| Record and media retry (`retryAttachment`)                | `AttachmentControls.tsx`                      | `-post-{postId}-record-retry`, `-post-{postId}-media-retry`                                                                      | unit                         |
| Unreadable image / GIF failure copy                       | `AttachmentControls.tsx`                      | `-media-{mediaId}`                                                                                                               | unit, manual web             |
| Alt text editing                                          | `AttachmentControls.tsx`                      | `-media-{mediaId}-alt`, `-alt-input`, `-alt-save`                                                                                | manual iOS                   |
| Video captions editing (`setVideoCaptions`)               | `AttachmentControls.tsx`                      | `-media-{mediaId}-captions`, `-caption-{i}-lang`, `-caption-{i}-content`, `-caption-{i}-remove`, `-caption-add`, `-caption-save` | unit, manual iOS, manual web |
| Caption upload status and retry                           | `AttachmentControls.tsx`                      | `-media-{mediaId}-caption-{i}-status`, `-caption-{i}-retry`                                                                      | unit                         |
| Capacity display                                          | `PostCard.tsx`                                | none                                                                                                                             | manual web                   |
| Removal / reset while uploads run                         | store, `useTesterSession.ts`                  | `-media-{mediaId}-remove`, `-reset`                                                                                              | unit                         |

## Gates

| Control / feature                                         | File               | Test IDs                 | Coverage               |
| --------------------------------------------------------- | ------------------ | ------------------------ | ---------------------- |
| Threadgate and postgate via the shared interaction dialog | `GateControls.tsx` | `-gates-open`            | manual iOS, manual web |
| Unknown rules preserved on edits, explicit discard        | `gateRules.ts`     | `-gates-discard-unknown` | unit                   |

## Planning and publishing

| Control / feature                                                               | File                                                | Test IDs                                                                                                 | Coverage         |
| ------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------- |
| No-write plan with busy/success/failure states                                  | `PlanSection.tsx`, `usePlanRunner.ts`               | `-plan`, `-plan-result`, `-plan-error`, `-plan-clear`                                                    | unit, manual iOS |
| Redacted structural summary and expandable structure view                       | `PlanSection.tsx`, `summarizeThreadPlan.ts`         | `-plan-structure-toggle`, `-plan-structure`, `-plan-post-{index}-structure`                              | unit, manual iOS |
| Plan summary line with singular/plural counts                                   | `PlanSection.tsx`                                   | `-plan-result`                                                                                           | manual web       |
| Full planned records as expandable, selectable JSON                             | `PlanSection.tsx`                                   | `-plan-records-toggle`, `-plan-records`                                                                  | unit             |
| Static error hints per code, including `text-too-long`                          | `PlanSection.tsx`, `copy.ts`                        | `-plan-error`                                                                                            | unit             |
| Stale marking after edits; cleared on reset, session, account change            | `usePlanRunner.ts`                                  | `-plan-stale`                                                                                            | unit             |
| Empty-post confirmation re-plan                                                 | `PlanSection.tsx`, `usePlanRunner.ts`               | `-plan-confirm-skip`                                                                                     | unit             |
| Required-alt-text toggle; a change marks the plan stale                         | `DebugComposer.tsx`, `usePlanRunner.ts`             | none                                                                                                     | unit             |
| Publish checkbox, publish lock (rejections unlock), retained plan, planned URIs | `DebugComposer.tsx`, `PlanSection.tsx`, `writer.ts` | `-publish-controls`, `-publish-enable`, `-publish-gates`, `-publish`, `-publish-status`, `-publish-uris` | unit             |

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

- Android UI.
- Attaching several files to the web picker in one go. The picker's file input
  has `multiple` set, but Chrome DevTools MCP rejects multi-file uploads, so
  only single-file selection was exercised by hand.
- Paste and drag-and-drop media input (adapter and store tests only; no
  composer text input is wired to it).
- Real publishing: the writer is unit-tested with fake clients, and no run
  published a post or gate.
