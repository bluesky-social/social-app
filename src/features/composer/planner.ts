import {TID} from '@atproto/common-web'
import {type $Typed, type BlobRef, type Client} from '@atproto/lex'
import {
  type AtUriString,
  type DidString,
  isValidTid,
  toDatetimeString,
  type UriString,
} from '@atproto/syntax'
import {type RichText} from '@bsky/sdk/richtext'

import {computeCid} from '#/lib/api/computeCid'
import {
  type ResolvedLink,
  resolveGif as resolveSharedGif,
} from '#/lib/api/resolve'
import {resolveRichText} from '#/lib/api/resolveRichText'
import {withCreator} from '#/lib/at-card'
import {MAX_GRAPHEME_LENGTH} from '#/lib/constants'
import {createGIFDescription} from '#/lib/gif-alt-text'
import {
  type ComposerErrorKind,
  type ComposerErrorRecovery,
  type ComposerOnError,
  isComposerCancellation,
  reportComposerError,
} from '#/features/composer/errorReporting'
import {getCaptionsReadiness} from '#/features/composer/store/captions'
import {cloneSerializable} from '#/features/composer/store/initialState'
import {
  MAX_IMAGES_PER_POST,
  validDimensions,
} from '#/features/composer/store/media'
import {
  type MediaAttachment,
  type MediaCardValue,
  type PostMediaImage,
  type PostMediaItem,
  type PostMediaVideo,
  type ThreadPost,
  type ThreadReplyTarget,
  type ThreadState,
} from '#/features/composer/store/types'
import {releaseGifThumbnail as releaseSharedGifThumbnail} from '#/features/composer/store/uploads/mediaRelease'
import {type Gif} from '#/features/gifPicker/types'
import {app, chat, com} from '#/lexicons'
import * as bsky from '#/types/bsky'

export type ThreadPlanErrorCode =
  | 'missing-dependency'
  | 'invalid-snapshot'
  | 'empty-composition'
  | 'empty-post-requires-confirmation'
  | 'missing-alt-text'
  | 'attachment-not-ready'
  | 'media-failed'
  | 'unsupported-attachment'
  | 'reply-resolution-failed'
  | 'reply-not-found'
  | 'rich-text-resolution-failed'
  | 'text-too-long'
  | 'thumbnail-upload-failed'
  | 'invalid-record-key'
  | 'invalid-record'
  | 'invalid-write-input'
  | 'unexpected-error'

export type ThreadPlanError = {
  code: ThreadPlanErrorCode
  message: string
  /** Position of the offending post within the captured snapshot order. */
  postIndex?: number
  postId?: string
  mediaId?: string
  collection?: string
  /** Non-enumerable diagnostic; never render or log without deliberate policy. */
  readonly cause?: unknown
}

/**
 * Caller-supplied submission policy that is not a lexicon constraint. These
 * decisions belong to the composing surface (user preferences, confirmation
 * dialogs), so the planner takes them as explicit inputs.
 */
export type PlannerPreflight = {
  /**
   * Mirrors the user's require-alt-text preference. When true, resolved
   * images, GIFs, and non-failed videos without alt text fail preflight.
   */
  requireAltText?: boolean
  /**
   * Production asks for confirmation before skipping empty posts in the
   * middle of a thread. Pass true only after that confirmation; otherwise a
   * non-trailing empty post returns a structured error.
   */
  skipEmptyPostsConfirmed?: boolean
  /**
   * Mirrors the `TopicsEnable` feature gate. When false, each post's topic
   * stays in the composition but is left out of its record. Required so a
   * caller can't drop topics by omission or write them past the gate.
   */
  includeTopics: boolean
}

export type PlannerDependencies = {
  /** DID that owns every planned post and gate record. */
  did: string
  /** AppView client used only for authoritative rich-text and reply reads. */
  appviewClient?: Client
  /** Captured once per plan. */
  now?: () => Date
  /**
   * Test-only deterministic key seam. When absent, keys always come from the
   * collision-resistant TID.next sequence. Either way keys must be valid
   * TIDs and unique per plan.
   */
  __createRkey?: (index: number, createdAt: Date) => string
  /**
   * Resolve the actual reply refs of the external parent; never fabricate a
   * root from a preview. The default reads the parent through the AppView
   * and uses its authoritative uri/cid for the parent ref.
   */
  resolveReply?: (
    replyTo: ThreadReplyTarget,
  ) => Promise<NonNullable<app.bsky.feed.post.Main['reply']>>
  /** Uploads a card/GIF thumbnail. This is a blob upload, never a record write. */
  uploadBlob?: (input: {path: string; mime: string}) => Promise<BlobRef>
  /**
   * Resolves a GIF into an external embed with a thumbnail. Defaults to the
   * shared `resolveGif`, paired with its thumbnail release; injectable to
   * keep planner tests off the network.
   */
  resolveGif?: (gif: Gif) => Promise<Extract<ResolvedLink, {type: 'external'}>>
  /**
   * Frees the thumbnail a caller-supplied `resolveGif` created; ignored when
   * `resolveGif` is defaulted, since the default brings its own. The planner
   * resolves the GIF on every plan, so each thumbnail belongs to one planning
   * call; it is released once its upload settles, success or failure. Pass it
   * only with a resolver whose thumbnails are fresh per call, never one that
   * returns caller-owned or cached files. Failures are ignored.
   */
  releaseGifThumbnail?: (thumb: {path: string}) => void
}

export type PlannedPost = {
  postId: string
  rkey: string
  uri: string
  cid: string
  record: app.bsky.feed.post.Main
}

export type PlannedWrite =
  com.atproto.repo.applyWrites.$InputBody['writes'][number]

/**
 * A successful plan: the exact applyWrites input plus each post's record key,
 * URI, CID, and full record. It carries post contents, so nothing logs it by
 * default; the tester's `summarizeThreadPlan` is a redacted summary.
 */
export type ThreadPlan = {
  ok: true
  input: com.atproto.repo.applyWrites.$InputBody
  posts: PlannedPost[]
  writes: PlannedWrite[]
}

export type ThreadPlanResult = ThreadPlan | {ok: false; error: ThreadPlanError}

class PlannerFailure extends Error {
  constructor(
    readonly detail: ThreadPlanError,
    cause?: unknown,
  ) {
    super(detail.message, {cause})
    if (cause !== undefined)
      Object.defineProperty(detail, 'cause', {value: cause})
  }
}

/**
 * Construct a complete, locally validated applyWrites input without writing it.
 * No post or gate record is written, but card and GIF thumbnails are uploaded
 * as blobs. Plan again after any edit; `writeThreadPlan` sends the result.
 *
 * Snapshot policy: callers pass one published store snapshot. Published
 * snapshots are immutable - the store replaces changed branches instead of
 * mutating them - so the planner captures the snapshot reference once and
 * relies on that contract instead of defensively copying. It never reads the
 * store again, never mixes a later upload/edit into the captured snapshot,
 * and never waits in a React effect. An upload that completes after capture
 * is visible to the next planning attempt, while an edit during another
 * caller's preparation cannot affect the in-flight plan. Pending or failed
 * work in the captured snapshot returns a structured error instead of being
 * serialized.
 *
 * Preflight policy: an all-empty composition is rejected, trailing empty
 * posts are dropped, and non-trailing empty posts require the caller's
 * explicit confirmation before being skipped. A post is empty only when it
 * has no trimmed text, no attachments, and no explicit tags - a tags-only
 * post has content and is never silently discarded. Required alt text and
 * whether topics are written are caller policy passed through `preflight`, not
 * lexicon constraints.
 *
 * Text goes through the shared `resolveRichText` (authoritative mention
 * facets, link shortening). A post over `MAX_GRAPHEME_LENGTH` graphemes after
 * shortening fails with `text-too-long` before any embed work.
 */
export async function planThread({
  snapshot,
  dependencies,
  preflight,
  onError,
}: {
  snapshot: ThreadState
  dependencies: PlannerDependencies
  preflight: PlannerPreflight
  /** Pass a session/attempt-guarded callback when planning can be superseded. */
  onError?: ComposerOnError
}): Promise<ThreadPlanResult> {
  try {
    validateSnapshot({snapshot, dependencies})
    /* Capture the immutable snapshot's branches once, before the first await.
     * Concurrent store edits publish new snapshots and cannot alter these. */
    const {posts, replyTo, threadgateAllowRules, postgateEmbeddingRules} =
      snapshot
    const entries = preflightEntries({
      allEntries: Object.entries(posts),
      preflight,
    })
    const now = resolvePlanTime({dependencies})
    const externalReply = replyTo
      ? await resolveExternalReply({replyTo, dependencies})
      : undefined

    const records = await buildPostRecords({
      entries,
      now,
      dependencies,
      includeTopics: preflight.includeTopics,
    })
    const plannedPosts = await assignThreadRefs({
      records,
      did: dependencies.did,
      now,
      createRkey: dependencies.__createRkey,
      externalReply,
    })
    const {input, writes} = buildWrites({
      posts: plannedPosts.map((post, order) => ({
        post,
        postIndex: records[order].postIndex,
      })),
      did: dependencies.did,
      isReply: !!replyTo,
      threadgateAllowRules,
      postgateEmbeddingRules,
    })
    return {ok: true, input, posts: plannedPosts, writes}
  } catch (error) {
    const detail =
      error instanceof PlannerFailure
        ? error.detail
        : new PlannerFailure(
            {code: 'unexpected-error', message: 'Record planning failed'},
            error,
          ).detail
    const reporting = PLAN_ERROR_REPORTING[detail.code]
    if (reporting && !isComposerCancellation({cause: detail.cause})) {
      reportComposerError({
        onError,
        event: {
          source: 'planner',
          code: detail.code,
          postId: detail.postId,
          mediaId: detail.mediaId,
          ...reporting,
        },
        cause: detail.cause,
      })
    }
    return {ok: false, error: detail}
  }
}

/**
 * How each planner failure is reported. null: preflight/validation failures
 * the caller fixes; never sent to onError. Preflight, record validation and
 * existing store failures stay local: reading a failed upload in a snapshot
 * is not a new failed attempt.
 */
const PLAN_ERROR_REPORTING: Record<
  ThreadPlanErrorCode,
  {kind: ComposerErrorKind; recovery: ComposerErrorRecovery} | null
> = {
  'missing-dependency': {kind: 'unexpected', recovery: 'none'},
  'invalid-snapshot': {kind: 'unexpected', recovery: 'none'},
  'empty-composition': null,
  'empty-post-requires-confirmation': null,
  'missing-alt-text': null,
  'attachment-not-ready': null,
  'media-failed': null,
  'unsupported-attachment': null,
  'reply-resolution-failed': {kind: 'operational', recovery: 'retry'},
  /* An expected outcome the user sees; not a failure to report. */
  'reply-not-found': null,
  'rich-text-resolution-failed': {kind: 'operational', recovery: 'retry'},
  'text-too-long': null,
  'thumbnail-upload-failed': {kind: 'operational', recovery: 'retry'},
  'invalid-record-key': {kind: 'unexpected', recovery: 'none'},
  'invalid-record': null,
  'invalid-write-input': {kind: 'unexpected', recovery: 'none'},
  'unexpected-error': {kind: 'unexpected', recovery: 'none'},
}

/** The planner's single clock read, captured once per plan. */
function resolvePlanTime({
  dependencies,
}: {
  dependencies: PlannerDependencies
}): Date {
  const now = dependencies.now?.() ?? new Date()
  if (!Number.isFinite(now.getTime())) {
    throw failure({
      code: 'invalid-snapshot',
      message: 'Composition time is invalid',
    })
  }
  return now
}

type PlanEntry = {postId: string; postIndex: number; post: ThreadPost}

type PostRecord = {
  postId: string
  postIndex: number
  /** Unsigned: no reply ref yet, since refs depend on record keys and CIDs. */
  record: app.bsky.feed.post.Main
}

/**
 * Per accepted post, normalize rich text and build embeds, labels, langs and
 * tags into an unsigned post record. Async: performs the rich-text reads and
 * media/GIF/card uploads. Reply resolution happens earlier in the pipeline so
 * its errors come first.
 */
async function buildPostRecords({
  entries,
  now,
  dependencies,
  includeTopics,
}: {
  entries: PlanEntry[]
  now: Date
  dependencies: PlannerDependencies
  includeTopics: boolean
}): Promise<PostRecord[]> {
  const records: PostRecord[] = []
  for (const [order, entry] of entries.entries()) {
    const {postId, postIndex, post} = entry
    const richText = await normalizeRichText({
      text: post.text,
      appviewClient: dependencies.appviewClient,
      postIndex,
      postId,
    })
    /*
     * Checked on the shortened text (legacy parity) and before the embed so a
     * post that cannot be sent never uploads a card thumbnail.
     */
    if (richText.graphemeLength > MAX_GRAPHEME_LENGTH) {
      throw failure({
        code: 'text-too-long',
        message: 'Post text is too long',
        postIndex,
        postId,
      })
    }
    const embed = await buildEmbed({
      media: post.attachments.media,
      record: post.attachments.record,
      postIndex,
      postId,
      dependencies,
    })
    const labels = post.labels.length
      ? {
          $type: 'com.atproto.label.defs#selfLabels' as const,
          values: post.labels.map(val => ({val})),
        }
      : undefined

    const record: app.bsky.feed.post.Main = {
      $type: 'app.bsky.feed.post',
      createdAt: toDatetimeString(new Date(now.getTime() + order)),
      text: richText.text,
      ...(richText.facets ? {facets: richText.facets} : {}),
      ...(post.langs.length ? {langs: post.langs.slice(0, 3)} : {}),
      ...(labels ? {labels} : {}),
      ...(post.tags.length ? {tags: [...post.tags]} : {}),
      ...(includeTopics && post.topic ? {topic: {value: post.topic}} : {}),
      ...(embed ? {embed} : {}),
    }
    records.push({postId, postIndex, record})
  }
  return records
}

/**
 * Assign record keys, URIs and CIDs, and chain the reply refs: the first post
 * replies to the external parent (if any) and each later post replies to the
 * previous one while keeping the original thread root.
 */
async function assignThreadRefs({
  records,
  did,
  now,
  createRkey,
  externalReply,
}: {
  records: PostRecord[]
  did: string
  now: Date
  createRkey: PlannerDependencies['__createRkey']
  externalReply: app.bsky.feed.post.Main['reply']
}): Promise<PlannedPost[]> {
  const plannedPosts: PlannedPost[] = []
  const usedKeys = new Set<string>()
  let tid: TID | undefined
  let reply = externalReply
  for (const [order, entry] of records.entries()) {
    const createdAt = new Date(now.getTime() + order)
    let rkey: string
    if (createRkey) {
      rkey = createRkey(order, createdAt)
    } else {
      tid = TID.next(tid)
      rkey = tid.toString()
    }
    if (!isValidTid(rkey)) {
      throw failure({
        code: 'invalid-record-key',
        message: 'Post record key is not a valid TID',
        postIndex: entry.postIndex,
        postId: entry.postId,
      })
    }
    if (usedKeys.has(rkey)) {
      throw failure({
        code: 'invalid-record-key',
        message: 'Post record keys must be unique within a plan',
        postIndex: entry.postIndex,
        postId: entry.postId,
      })
    }
    usedKeys.add(rkey)
    const uri = `at://${did}/app.bsky.feed.post/${rkey}` as AtUriString
    const record: app.bsky.feed.post.Main = reply
      ? {...entry.record, reply}
      : entry.record
    const cid = await computeCid(record)
    plannedPosts.push({postId: entry.postId, rkey, uri, cid, record})
    const ref = {uri, cid}
    reply = {root: reply?.root ?? ref, parent: ref}
  }
  return plannedPosts
}

/**
 * Build the post, threadgate and postgate creates in write order, validating
 * every record and the final applyWrites input. `postIndex` is the post's
 * position in the snapshot, which differs from its write order once empty
 * posts are skipped.
 *
 * Gate placement: a threadgate is written for the first planned post when
 * allow rules are defined (including `[]`, nobody may reply), never when
 * everybody may reply, and never for a reply, since a threadgate only applies
 * to a thread's root post. A postgate is written for every planned post,
 * replies included, when the shared embedding rules are nonempty. Gates reuse
 * their post's record key in their own collection, and its URI and time.
 */
function buildWrites({
  posts,
  did,
  isReply,
  threadgateAllowRules,
  postgateEmbeddingRules,
}: {
  posts: Array<{post: PlannedPost; postIndex: number}>
  did: string
  isReply: boolean
  threadgateAllowRules: ThreadState['threadgateAllowRules']
  postgateEmbeddingRules: ThreadState['postgateEmbeddingRules']
}): {
  input: com.atproto.repo.applyWrites.$InputBody
  writes: PlannedWrite[]
} {
  const writes: PlannedWrite[] = []
  for (const [order, {post: planned, postIndex}] of posts.entries()) {
    addValidatedWrite({
      writes,
      write: {
        $type: 'com.atproto.repo.applyWrites#create',
        collection: 'app.bsky.feed.post',
        rkey: planned.rkey,
        value: planned.record,
      },
      postIndex,
      postId: planned.postId,
    })

    /*
     * Gate records intentionally reuse their post's record key in another
     * collection; only post keys must be unique among themselves. A
     * threadgate only applies to a thread's root post, so a reply never
     * gets one; postgates cover their own post, so every post gets one.
     */
    if (order === 0 && !isReply && threadgateAllowRules !== undefined) {
      const value: app.bsky.feed.threadgate.Main = {
        $type: 'app.bsky.feed.threadgate',
        post: planned.uri as AtUriString,
        createdAt: planned.record.createdAt,
        allow: threadgateAllowRules.map(rule =>
          cloneSerializable({value: rule}),
        ),
      }
      addValidatedWrite({
        writes,
        write: {
          $type: 'com.atproto.repo.applyWrites#create',
          collection: 'app.bsky.feed.threadgate',
          rkey: planned.rkey,
          value,
        },
        postIndex,
        postId: planned.postId,
      })
    }

    if (postgateEmbeddingRules.length > 0) {
      const value: app.bsky.feed.postgate.Main = {
        $type: 'app.bsky.feed.postgate',
        post: planned.uri as AtUriString,
        createdAt: planned.record.createdAt,
        embeddingRules: postgateEmbeddingRules.map(rule =>
          cloneSerializable({value: rule}),
        ),
      }
      addValidatedWrite({
        writes,
        write: {
          $type: 'com.atproto.repo.applyWrites#create',
          collection: 'app.bsky.feed.postgate',
          rkey: planned.rkey,
          value,
        },
        postIndex,
        postId: planned.postId,
      })
    }
  }

  const input: com.atproto.repo.applyWrites.$InputBody = {
    repo: did as DidString,
    writes,
    validate: true,
  }
  const inputValidation =
    com.atproto.repo.applyWrites.main.input.schema.$safeParse(input)
  if (!inputValidation.success) {
    throw failure({
      code: 'invalid-write-input',
      message: 'Generated write input failed validation',
    })
  }
  return {input, writes}
}

/**
 * Empty-post handling: reject an all-empty composition, silently drop
 * trailing empty posts, and require explicit confirmation before skipping
 * empty posts in the middle of the thread. Attachment-only posts are not
 * empty; pending/failed attachments keep their posts and fail later
 * readiness checks instead of being dropped.
 */
function preflightEntries({
  allEntries,
  preflight,
}: {
  allEntries: Array<[string, ThreadPost]>
  preflight: PlannerPreflight
}): PlanEntry[] {
  const emptyFlags = allEntries.map(([, post]) => isEmptyThreadPost({post}))
  if (emptyFlags.every(Boolean)) {
    throw failure({
      code: 'empty-composition',
      message: 'Composition has no content to post',
    })
  }

  if (preflight.requireAltText) {
    requireAltText({allEntries})
  }

  const lastNonEmptyIndex = emptyFlags.lastIndexOf(false)
  const firstNonTrailingEmpty = emptyFlags.findIndex(
    (empty, index) => empty && index < lastNonEmptyIndex,
  )
  if (firstNonTrailingEmpty !== -1 && !preflight.skipEmptyPostsConfirmed) {
    throw failure({
      code: 'empty-post-requires-confirmation',
      message: 'Skipping an empty post inside the thread requires confirmation',
      postIndex: firstNonTrailingEmpty,
      postId: allEntries[firstNonTrailingEmpty][0],
    })
  }

  return allEntries
    .map(([postId, post], postIndex) => ({postId, postIndex, post}))
    .filter(({postIndex}) => !emptyFlags[postIndex])
}

/**
 * A post is empty when it has no trimmed text, no attachments, and no explicit
 * tags: a post carrying only tags has content and must not be silently
 * discarded. The pending link is not content: planning ignores it, so a link
 * still resolving is simply not attached. A topic is not content either,
 * matching the existing composer.
 */
function isEmptyThreadPost({post}: {post: ThreadPost}): boolean {
  return (
    post.text.trim().length === 0 &&
    !post.attachments.media &&
    !post.attachments.record &&
    post.tags.length === 0
  )
}

/**
 * Preference-dependent alt-text preflight: GIFs always need alt text, and
 * images and videos need it unless their upload already failed (the failure
 * error takes precedence).
 */
function requireAltText({
  allEntries,
}: {
  allEntries: Array<[string, ThreadPost]>
}) {
  for (const [postIndex, [postId, post]] of allEntries.entries()) {
    const media = post.attachments.media
    if (!media || media.state !== 'resolved') continue
    if (media.kind === 'images') {
      const missing = media.items.find(
        item => item.upload.state !== 'failed' && !item.altText,
      )
      if (missing) {
        throw failure({
          code: 'missing-alt-text',
          message: 'One or more images is missing alt text',
          postIndex,
          postId,
          mediaId: missing.id,
        })
      }
    } else if (media.kind === 'gif') {
      if (!media.item.altText) {
        throw failure({
          code: 'missing-alt-text',
          message: 'A GIF is missing alt text',
          postIndex,
          postId,
          mediaId: media.item.id,
        })
      }
    } else if (media.kind === 'video') {
      if (media.item.upload.state !== 'failed' && !media.item.altText) {
        throw failure({
          code: 'missing-alt-text',
          message: 'A video is missing alt text',
          postIndex,
          postId,
          mediaId: media.item.id,
        })
      }
    }
  }
}

function validateSnapshot({
  snapshot,
  dependencies,
}: {
  snapshot: ThreadState
  dependencies: PlannerDependencies
}) {
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    !snapshot.posts ||
    typeof snapshot.posts !== 'object' ||
    Array.isArray(snapshot.posts) ||
    !Array.isArray(snapshot.postgateEmbeddingRules) ||
    (snapshot.threadgateAllowRules !== undefined &&
      !Array.isArray(snapshot.threadgateAllowRules))
  ) {
    throw failure({
      code: 'invalid-snapshot',
      message: 'Composition snapshot is invalid',
    })
  }
  if (!dependencies.did || !dependencies.did.startsWith('did:')) {
    throw failure({
      code: 'missing-dependency',
      message: 'A repository DID is required',
    })
  }
  if (Object.keys(snapshot.posts).length === 0) {
    throw failure({
      code: 'invalid-snapshot',
      message: 'Composition has no posts',
    })
  }
  for (const [postId, post] of Object.entries(snapshot.posts)) {
    if (!Array.isArray(post.tags)) {
      throw failure({
        code: 'invalid-snapshot',
        message: 'Post tags are invalid',
        postId,
      })
    }
  }
}

async function normalizeRichText({
  text,
  appviewClient,
  postIndex,
  postId,
}: {
  text: string
  appviewClient: Client | undefined
  postIndex: number
  postId: string
}): Promise<RichText> {
  if (!appviewClient) {
    throw failure({
      code: 'missing-dependency',
      message: 'An AppView client is required for rich-text resolution',
      postIndex,
      postId,
    })
  }
  try {
    return await resolveRichText({appviewClient, text})
  } catch (cause) {
    throw failure({
      code: 'rich-text-resolution-failed',
      message: 'Rich-text resolution failed',
      postIndex,
      postId,
      cause,
    })
  }
}

/**
 * Resolve the reply refs of the external parent: the parent ref comes from
 * the fetched post (not the local preview), the root is the parent's own
 * root when the parent is itself a reply, and otherwise the parent is the
 * root.
 */
async function resolveExternalReply({
  replyTo,
  dependencies,
}: {
  replyTo: ThreadReplyTarget
  dependencies: PlannerDependencies
}): Promise<NonNullable<app.bsky.feed.post.Main['reply']>> {
  if (dependencies.resolveReply) {
    try {
      return await dependencies.resolveReply(replyTo)
    } catch (cause) {
      throw failure({
        code: 'reply-resolution-failed',
        message: 'Reply root could not be resolved',
        cause,
      })
    }
  }
  if (!dependencies.appviewClient) {
    throw failure({
      code: 'missing-dependency',
      message: 'An AppView client is required to resolve a reply root',
    })
  }
  let data
  try {
    data = await dependencies.appviewClient.call(app.bsky.feed.getPosts, {
      uris: [replyTo.uri as AtUriString],
    })
  } catch (cause) {
    throw failure({
      code: 'reply-resolution-failed',
      message: 'Reply root could not be resolved',
      cause,
    })
  }
  const parentPost = data.posts[0]
  if (!parentPost) {
    throw failure({
      code: 'reply-not-found',
      message: 'The post being replied to no longer exists',
    })
  }
  const parentRef = {uri: parentPost.uri, cid: parentPost.cid}
  let rootRef: com.atproto.repo.strongRef.Main = parentRef
  if (
    bsky.isType(app.bsky.feed.post, parentPost.record) &&
    parentPost.record.reply
  ) {
    rootRef = parentPost.record.reply.root
  }
  return {root: rootRef, parent: parentRef}
}

async function buildEmbed({
  media,
  record,
  ...context
}: {
  media: MediaAttachment | undefined
  record: ThreadState['posts'][string]['attachments']['record']
  postIndex: number
  postId: string
  dependencies: PlannerDependencies
}): Promise<PlannedEmbed | undefined> {
  const recordEmbed: $Typed<app.bsky.embed.record.Main> | undefined = record
    ? {
        $type: 'app.bsky.embed.record',
        record: requireResolvedRecord({attachment: record, ...context}),
      }
    : undefined
  const mediaEmbed = media
    ? await buildMediaEmbed({media, ...context})
    : undefined
  if (recordEmbed && mediaEmbed) {
    return {
      $type: 'app.bsky.embed.recordWithMedia',
      record: recordEmbed,
      media: mediaEmbed,
    }
  }
  return recordEmbed ?? mediaEmbed
}

function requireResolvedRecord({
  attachment,
  ...context
}: {
  attachment: NonNullable<ThreadState['posts'][string]['attachments']['record']>
  postIndex: number
  postId: string
}): com.atproto.repo.strongRef.Main {
  if (attachment.state !== 'resolved') {
    throw failure({
      code:
        attachment.state === 'failed' ? 'media-failed' : 'attachment-not-ready',
      message: 'Record attachment is not ready',
      postIndex: context.postIndex,
      postId: context.postId,
    })
  }
  // The output record set owns its refs; copy out of the shared snapshot.
  return {...attachment.record}
}

/**
 * One to four images become `embed.images` and five to ten `embed.gallery`.
 * A GIF is resolved again on every plan, so its fresh thumbnail belongs to
 * this plan and is released once its upload settles; custom alt text is kept.
 * Card thumbnails belong to the store and are never released here.
 */
async function buildMediaEmbed({
  media,
  ...context
}: {
  media: MediaAttachment
  postIndex: number
  postId: string
  dependencies: PlannerDependencies
}): Promise<PlannedMediaEmbed> {
  if (media.state !== 'resolved') {
    throw failure({
      code: media.state === 'failed' ? 'media-failed' : 'attachment-not-ready',
      message: 'Media attachment is not ready',
      postIndex: context.postIndex,
      postId: context.postId,
    })
  }
  if (media.kind === 'images') {
    if (media.items.length < 1 || media.items.length > MAX_IMAGES_PER_POST) {
      throw failure({
        code: 'unsupported-attachment',
        message: 'Image count is outside the supported range',
        postIndex: context.postIndex,
        postId: context.postId,
      })
    }
    const images = media.items.map(item => imageRecord({item, ...context}))
    return images.length <= 4
      ? {$type: 'app.bsky.embed.images', images}
      : {
          $type: 'app.bsky.embed.gallery',
          items: images.map(image => ({
            $type: 'app.bsky.embed.gallery#image' as const,
            ...image,
          })),
        }
  }
  if (media.kind === 'video') {
    return videoRecord({item: media.item, ...context})
  }
  if (media.kind === 'gif') {
    const {resolve, release} = gifResolver({
      dependencies: context.dependencies,
    })
    let resolved: Extract<ResolvedLink, {type: 'external'}>
    try {
      resolved = await resolve(media.item.gif)
    } catch (cause) {
      throw failure({
        code: 'thumbnail-upload-failed',
        message: 'GIF embed preparation failed',
        postIndex: context.postIndex,
        postId: context.postId,
        mediaId: media.item.id,
        cause,
      })
    }
    let external: $Typed<app.bsky.embed.external.Main>
    try {
      external = await externalRecord({link: resolved, ...context})
    } finally {
      releaseGifThumbnailQuietly({resolved, release})
    }
    return {
      ...external,
      external: {
        ...external.external,
        /* A nonempty user alt is preserved with the user prefix; otherwise
         * fall back to the provider title. */
        description: createGIFDescription(resolved.title, media.item.altText),
      },
    }
  }
  return externalRecord({link: media, ...context})
}

/**
 * The shared resolver writes a fresh thumbnail on every call, so it always
 * comes with its release. A caller-supplied resolver keeps only the release
 * the caller passes.
 */
function gifResolver({dependencies}: {dependencies: PlannerDependencies}) {
  return dependencies.resolveGif
    ? {
        resolve: dependencies.resolveGif,
        release: dependencies.releaseGifThumbnail,
      }
    : {resolve: resolveSharedGif, release: releaseSharedGifThumbnail}
}

/** The thumbnail's only reader, its upload, has settled by the time this runs. */
function releaseGifThumbnailQuietly({
  resolved,
  release,
}: {
  resolved: Extract<ResolvedLink, {type: 'external'}>
  release: PlannerDependencies['releaseGifThumbnail']
}) {
  const path = resolved.thumb?.source.path
  if (!path) return
  try {
    release?.({path})
  } catch {
    /* A leftover cache file is harmless; it must not fail the plan. */
  }
}

type ImageData = {
  image: BlobRef
  alt: string
  aspectRatio: {width: number; height: number}
}

type PlannedMediaEmbed =
  | $Typed<app.bsky.embed.images.Main>
  | $Typed<app.bsky.embed.gallery.Main>
  | $Typed<app.bsky.embed.video.Main>
  | $Typed<app.bsky.embed.external.Main>

type PlannedEmbed =
  | $Typed<app.bsky.embed.images.Main>
  | $Typed<app.bsky.embed.gallery.Main>
  | $Typed<app.bsky.embed.video.Main>
  | $Typed<app.bsky.embed.external.Main>
  | $Typed<app.bsky.embed.record.Main>
  | $Typed<app.bsky.embed.recordWithMedia.Main>

function imageRecord({
  item,
  ...context
}: {
  item: PostMediaImage
  postIndex: number
  postId: string
}): ImageData {
  const blob = uploadedBlob({item, ...context})
  const source = item.prepared ?? item
  /* Lexicon aspect ratios are integers, the same as for video. */
  const dimensions = {
    width: Math.round(source.width ?? NaN),
    height: Math.round(source.height ?? NaN),
  }
  if (!validDimensions(dimensions)) {
    throw failure({
      code: 'invalid-record',
      message: 'Image dimensions are invalid',
      postIndex: context.postIndex,
      postId: context.postId,
      mediaId: item.id,
    })
  }
  return {
    image: blob,
    alt: item.altText,
    aspectRatio: {width: dimensions.width, height: dimensions.height},
  }
}

function videoRecord({
  item,
  ...context
}: {
  item: PostMediaVideo
  postIndex: number
  postId: string
}): $Typed<app.bsky.embed.video.Main> {
  /*
   * The file and each caption upload separately. Any failure wins over work
   * still in progress, so the caller learns what needs a retry first.
   */
  const captionsReadiness = getCaptionsReadiness({item})
  if (item.upload.state === 'failed' || captionsReadiness.state === 'failed') {
    throw failure({
      code: 'media-failed',
      message:
        item.upload.state === 'failed'
          ? 'Video upload failed'
          : 'A video caption upload failed',
      postIndex: context.postIndex,
      postId: context.postId,
      mediaId: item.id,
    })
  }
  if (item.upload.state !== 'uploaded' || captionsReadiness.state !== 'ready') {
    throw failure({
      code: 'attachment-not-ready',
      message:
        item.upload.state !== 'uploaded'
          ? 'Video upload is not ready'
          : 'Video caption upload is not ready',
      postIndex: context.postIndex,
      postId: context.postId,
      mediaId: item.id,
    })
  }
  /*
   * Same as the existing composer: lexicon integers, and a ratio that rounds
   * to zero is left off rather than failing the post.
   */
  const source = item.prepared ?? item
  const width = Math.round(source.width ?? NaN)
  const height = Math.round(source.height ?? NaN)
  const aspectRatio = width > 0 && height > 0 ? {width, height} : undefined
  const {captions} = captionsReadiness
  return {
    $type: 'app.bsky.embed.video',
    video: item.upload.blob,
    ...(item.altText ? {alt: item.altText} : {}),
    ...(captions.length ? {captions} : {}),
    ...(aspectRatio ? {aspectRatio} : {}),
    presentation: item.mimeType === 'image/gif' ? 'gif' : 'default',
  }
}

function uploadedBlob({
  item,
  ...context
}: {
  item: PostMediaItem
  postIndex: number
  postId: string
}): BlobRef {
  if (item.kind === 'gif' || item.upload.state !== 'uploaded') {
    throw failure({
      code:
        item.kind !== 'gif' && item.upload.state === 'failed'
          ? 'media-failed'
          : 'attachment-not-ready',
      message: 'Media upload is not ready',
      postIndex: context.postIndex,
      postId: context.postId,
      mediaId: item.kind === 'gif' ? undefined : item.id,
    })
  }
  return item.upload.blob
}

async function externalRecord({
  link,
  ...context
}: {
  link: MediaCardValue | Extract<ResolvedLink, {type: 'external'}>
  postIndex: number
  postId: string
  dependencies: PlannerDependencies
}): Promise<$Typed<app.bsky.embed.external.Main>> {
  let thumb: BlobRef | undefined
  const linkThumb = 'thumb' in link ? link.thumb : undefined
  if (linkThumb) {
    if (!context.dependencies.uploadBlob) {
      throw failure({
        code: 'missing-dependency',
        message: 'A blob uploader is required for an external thumbnail',
        postIndex: context.postIndex,
        postId: context.postId,
      })
    }
    try {
      thumb = await context.dependencies.uploadBlob({
        path: linkThumb.source.path,
        mime: linkThumb.source.mime,
      })
    } catch (cause) {
      throw failure({
        code: 'thumbnail-upload-failed',
        message: 'External thumbnail upload failed',
        postIndex: context.postIndex,
        postId: context.postId,
        cause,
      })
    }
  }

  if ('kind' in link && link.kind === 'chat-invite') {
    if (
      !link.view ||
      !bsky.matches(chat.bsky.group.defs.joinLinkPreviewView, link.view)
    ) {
      throw failure({
        code: 'unsupported-attachment',
        message: 'Chat invite preview is missing',
        postIndex: context.postIndex,
        postId: context.postId,
      })
    }
    return {
      $type: 'app.bsky.embed.external',
      external: {
        uri: link.uri as UriString,
        title: link.view.name,
        description: `${link.view.memberCount}/${link.view.memberLimit}`,
      },
    }
  }
  return {
    $type: 'app.bsky.embed.external',
    external: withCreator(
      {
        uri: link.uri as UriString,
        title: link.title,
        description: link.description,
        ...(thumb ? {thumb} : {}),
        ...(link.associatedRefs ? {associatedRefs: link.associatedRefs} : {}),
      },
      link.authorDid,
    ),
  }
}

function addValidatedWrite({
  writes,
  write,
  postIndex,
  postId,
}: {
  writes: PlannedWrite[]
  write: PlannedWrite
  postIndex: number
  postId: string
}) {
  if (write.$type !== 'com.atproto.repo.applyWrites#create') {
    throw failure({
      code: 'invalid-write-input',
      message: 'Unexpected write operation',
      postIndex,
      postId,
    })
  }
  const result =
    write.collection === 'app.bsky.feed.post'
      ? app.bsky.feed.post.$safeParse(write.value)
      : write.collection === 'app.bsky.feed.threadgate'
        ? app.bsky.feed.threadgate.$safeParse(write.value)
        : write.collection === 'app.bsky.feed.postgate'
          ? app.bsky.feed.postgate.$safeParse(write.value)
          : undefined
  if (!result?.success) {
    throw failure({
      code: 'invalid-record',
      message: 'Generated record failed lexicon validation',
      postIndex,
      postId,
      collection: write.collection,
    })
  }
  writes.push(write)
}

function failure({
  code,
  message,
  postIndex,
  postId,
  mediaId,
  collection,
  cause,
}: {
  code: ThreadPlanErrorCode
  message: string
  postIndex?: number
  postId?: string
  mediaId?: string
  collection?: string
  cause?: unknown
}): PlannerFailure {
  return new PlannerFailure(
    {
      code,
      message,
      postIndex,
      postId,
      mediaId,
      collection,
    },
    cause,
  )
}
