import deepEqual from 'fast-deep-equal'
import {nanoid} from 'nanoid/non-secure'

import {
  type LinkResolvers,
  type ResolvedLink,
  type resolveLink,
} from '#/lib/api/resolve'
import {
  type VideoAbandonReason,
  type VideoRestartReason,
} from '#/lib/media/video/types'
import {type AnalyticsContextType} from '#/analytics'
import {
  type ComposerOnError,
  isComposerCancellation,
  reportComposerError,
} from '#/features/composer/errorReporting'
import {
  type CaptionLanguageErrorCode,
  findCaptionUpload,
  hasRetryableCaptionFailure,
  isCaptionUploadFor,
  validateCaptionLanguages,
} from '#/features/composer/store/captions'
import {classifyLinkTarget} from '#/features/composer/store/classifyLinkTarget'
import {
  buildRecordAttachment,
  buildThreadPost,
  buildThreadState,
  cloneSerializable,
} from '#/features/composer/store/initialState'
import {
  createLinkResolver,
  type LinkRequest,
  type LinkResolution,
  type LinkResolutionErrorCode,
} from '#/features/composer/store/linkResolver'
import {
  buildPostMediaItem,
  computePostMediaSelectionsRemaining,
  filterMediaInputs,
  findMediaItem,
  getMediaItems,
  validDimensions,
} from '#/features/composer/store/media'
import type * as types from '#/features/composer/store/types'
import {
  createUploadService,
  type UploadUpdate,
} from '#/features/composer/store/uploads/service'
import {type UploadWorkerOverrides} from '#/features/composer/store/uploads/workers'

/** Whether the item's own upload is a failure `retryMediaUpload` restarts. */
function isRetryableFailedFile({item}: {item: types.PostMediaItem}): boolean {
  if (item.kind !== 'image' && item.kind !== 'video') return false
  return item.upload.state === 'failed' && item.upload.retryable
}

/** Whether `retryMediaUpload` has anything to restart: the file or a caption. */
function isRetryableFailedUpload({item}: {item: types.PostMediaItem}): boolean {
  return (
    isRetryableFailedFile({item}) ||
    (item.kind === 'video' && hasRetryableCaptionFailure({item}))
  )
}

/**
 * One isolated thread composition session, independent of React. Create one
 * per open composition (not per render) and call `destroy` when the session
 * ends; `ThreadStoreProvider` does not own it. A store needs an account:
 * `pdsClient`, `pdsUrl`, and `analytics` are required, and there is no
 * simulated-upload fallback.
 *
 * State and snapshots:
 * - Edit only through `actions`. `getState` returns plain data (no
 *   functions) that callers must treat as immutable, like the views and
 *   media metadata they pass in; nothing freezes them at runtime.
 * - Editable arrays and nested rules/reply data are copied at the boundary.
 *   Actions replace only the branches they touch, and recognized no-ops
 *   publish nothing, though not every setter checks semantic equality.
 * - User edits set `isDirty`; initialization, worker progress, link
 *   resolution, and retries do not.
 * - State holds failure codes, never copy, so the store and workers take no
 *   `i18n`. A failed upload or link carries `retryable`. Retry actions do
 *   nothing unless the target is currently a retryable failure, and nothing
 *   retries automatically.
 * - Empty or overlength text and pending or failed attachments are valid
 *   editing states; the planner checks readiness.
 *
 * Background work:
 * - Media uploads start as soon as media is added. Upload attempts are keyed
 *   by media ID, and link requests by post and destination (a slot or the
 *   pending link), so reordering never cancels or reassigns work and
 *   removing or replacing one thing cancels only its own work.
 * - `destroy` cancels uploads, invalidates link resolution, clears
 *   subscribers, and makes reporting inert. It does not abort the caller's
 *   own planning or other promises; guard those with session tokens. It also
 *   deletes the session's link card thumbnails, so a plan still uploading one
 *   fails: don't destroy a session whose plan you still mean to publish.
 *
 * Naming: public `set*`, `add*`, `move*`, `remove*`, `replace*`, and `retry*`
 * actions take positional arguments. Private helpers take one object argument
 * (type guards excepted): `apply*` writes a background result (an upload
 * update or a link resolution) into state, `start*` starts background work,
 * and `with*` returns an updated post copy without touching the store.
 */
export function createThreadStore({
  resolvers,
  pdsClient,
  pdsUrl,
  analytics,
  defaultLanguages,
  initialState,
  onError,
  __createId,
  __resolveLink,
  __uploadWorkers,
}: types.UploadRuntime & {
  resolvers: LinkResolvers
  /** The session's analytics: metrics now, and feature gates as needed. */
  analytics: AnalyticsContextType
  /**
   * Languages a post gets when it is created without any: the initial posts
   * (including adapter output with an empty list) and posts from `addPost`.
   * The store keeps a copy. `setPostLanguages` can still set any value,
   * including none.
   */
  defaultLanguages: readonly string[]
  initialState?: types.ThreadStoreInitialState
  /** Registered before normalization and eager initialization begin. */
  onError?: ComposerOnError
  /** Override id generation; useful for deterministic tests. */
  __createId?: () => string
  /** Override link resolver; useful for deterministic tests. */
  __resolveLink?: typeof resolveLink
  /**
   * Test-only worker seam; never selected implicitly in production. Wrap the
   * real worker (`realUploadWorkers` in the store tests) to run it with fake
   * dependencies.
   */
  __uploadWorkers?: UploadWorkerOverrides
}) {
  const id = __createId ?? nanoid
  const postDefaultLanguages = [...defaultLanguages]
  let destroyed = false
  /**
   * A report raised while `onError` is running is dropped, so a policy
   * callback that calls back into the store cannot recurse. Cancellations
   * (`AbortError` causes) are not reported either, except from the writer,
   * where an aborted dispatch may still have committed.
   */
  let reporting = false
  const reportError: ComposerOnError = (event, cause) => {
    if (destroyed || reporting) return
    if (event.source !== 'writer' && isComposerCancellation({cause})) return
    reporting = true
    try {
      reportComposerError({onError, event, cause})
    } finally {
      reporting = false
    }
  }
  let state: types.ThreadState
  try {
    state = buildThreadState({
      input: initialState ?? {},
      createId: id,
      defaultLanguages: postDefaultLanguages,
    })
  } catch (cause) {
    reportError(
      {
        source: 'initialization',
        code: 'initial-state-failed',
        kind: 'unexpected',
        recovery: 'none',
      },
      cause,
    )
    throw cause
  }
  const listeners = new Set<() => void>()

  const uploads = createUploadService({
    pdsClient,
    pdsUrl,
    metric: analytics.metric,
    onUpdate: applyUploadUpdate,
    __uploadWorkers,
  })
  const linkResolver = createLinkResolver({resolvers, resolve: __resolveLink})
  /**
   * One resolver key per post and destination (a slot or the pending link),
   * so destinations never supersede each other.
   */
  const linkKey = ({
    postId,
    target,
  }: {
    postId: string
    target: types.LinkTarget
  }) => `${target}:${postId}`

  /**
   * Publish the next snapshot. `fn` replaces the posts it touches in this
   * shallow working copy and must be pure. Run effects such as cancelling
   * uploads or link requests before calling this, never after: listeners run
   * synchronously on publish, so a later cancel would let a re-entrant
   * subscriber see or act on a request the new state no longer owns.
   * Returning null keeps the current snapshot and skips notification.
   * Returns whether a snapshot was published.
   */
  /**
   * Counts committed user edits, so a draft save can tell whether the content
   * it captured is still current. Upload progress and link resolution change
   * snapshots without changing content, so snapshot identity can't tell.
   */
  let contentRevision = 0
  /** Set by `markEdited` during one `mutateState` call. */
  let editedInMutation = false

  /** Records a user edit in the state being built; see `contentRevision`. */
  function markEdited(s: types.ThreadState) {
    s.isDirty = true
    editedInMutation = true
  }

  function mutateState(
    fn: (s: types.ThreadState) => types.ThreadState | null,
  ): boolean {
    if (destroyed) return false
    editedInMutation = false
    const next = fn({...state, posts: {...state.posts}})
    const edited = editedInMutation
    editedInMutation = false
    if (next === null) return false
    state = next
    if (edited) contentRevision += 1
    for (const listener of listeners) listener()
    return true
  }

  /**
   * Replace one live media item. Reads the item inside mutateState, so callers
   * never act on a stale lookup. Publishes nothing when the post or item is
   * gone or `update` returns null. Returns whether a change was published.
   */
  function updateMediaItem({
    postId,
    mediaId,
    dirty = false,
    update,
  }: {
    postId: string
    mediaId: string
    /** Mark the draft dirty (user edits); background progress passes false. */
    dirty?: boolean
    update: (item: types.PostMediaItem) => types.PostMediaItem | null
  }): boolean {
    return mutateState(s => {
      const post = s.posts[postId]
      const current = findMediaItem({post, mediaId})
      if (!post || !current) return null
      const next = update(current)
      if (!next) return null
      s.posts[postId] = withMediaItems({
        post,
        items: getMediaItems({media: post.attachments.media}).map(item =>
          item.id === mediaId ? next : item,
        ),
      })
      if (dirty) markEdited(s)
      return s
    })
  }

  // Public actions, in the order of the returned `actions` object.

  function setPostText(postId: string, text: string) {
    mutateState(s => {
      const post = s.posts[postId]
      if (!post || post.text === text) return null
      s.posts[postId] = {...post, text}
      markEdited(s)
      return s
    })
  }

  /** Copy caller-owned editable arrays at the store boundary. */
  function setPostLanguages(postId: string, languages: string[]) {
    mutateState(s => {
      const post = s.posts[postId]
      if (!post) return null
      if (deepEqual(post.langs, languages)) return null
      s.posts[postId] = {...post, langs: [...languages]}
      markEdited(s)
      return s
    })
  }

  function setPostLabels(postId: string, labels: string[]) {
    mutateState(s => {
      const post = s.posts[postId]
      if (!post) return null
      if (deepEqual(post.labels, labels)) return null
      s.posts[postId] = {...post, labels: [...labels]}
      markEdited(s)
      return s
    })
  }

  /** Edit explicit post tags without changing rich-text hashtag facets. */
  function setPostTags(postId: string, tags: string[]) {
    mutateState(s => {
      const post = s.posts[postId]
      if (!post) return null
      if (deepEqual(post.tags, tags)) return null
      s.posts[postId] = {...post, tags: [...tags]}
      markEdited(s)
      return s
    })
  }

  /** Set the post's topic by display value; undefined or empty clears it. */
  function setPostTopic(postId: string, topic: string | undefined) {
    mutateState(s => {
      const post = s.posts[postId]
      const next = topic || undefined
      if (!post || post.topic === next) return null
      const {topic: _previous, ...rest} = post
      s.posts[postId] = next ? {...rest, topic: next} : rest
      markEdited(s)
      return s
    })
  }

  /** Copy nested rules so caller mutations cannot alter published snapshots. */
  function setThreadgateAllowRules(
    allow: readonly types.ThreadgateAllowRule[] | undefined,
  ) {
    mutateState(s => {
      if (deepEqual(s.threadgateAllowRules, allow)) return null
      s.threadgateAllowRules = allow?.map(rule =>
        cloneSerializable({value: rule}),
      )
      markEdited(s)
      return s
    })
  }

  function setPostgateEmbeddingRules(
    embeddingRules: readonly types.PostgateEmbeddingRule[],
  ) {
    mutateState(s => {
      if (deepEqual(s.postgateEmbeddingRules, embeddingRules)) return null
      s.postgateEmbeddingRules = embeddingRules.map(rule =>
        cloneSerializable({value: rule}),
      )
      markEdited(s)
      return s
    })
  }

  /**
   * Adds a post and returns `{addedPostId}` only when the insertion succeeds;
   * a missing target or a destroyed store returns undefined.
   */
  function addPost(
    position: 'before' | 'after',
    postId: string,
  ): {addedPostId: string} | undefined {
    if (destroyed || !(postId in state.posts)) return undefined
    const newId = id()
    mutateState(s => {
      // Rebuild insertion order without changing existing post identities.
      const next: Record<string, types.ThreadPost> = {}
      for (const [k, v] of Object.entries(s.posts)) {
        if (position === 'before' && k === postId) {
          next[newId] = buildThreadPost({
            postId: newId,
            createId: id,
            defaultLanguages: postDefaultLanguages,
          })
        }
        next[k] = v
        if (position === 'after' && k === postId) {
          next[newId] = buildThreadPost({
            postId: newId,
            createId: id,
            defaultLanguages: postDefaultLanguages,
          })
        }
      }
      s.posts = next
      markEdited(s)
      return s
    })
    return {addedPostId: newId}
  }

  /**
   * Moves an existing post to its final zero-based thread index without
   * changing its identity. Same-position, invalid, and destroyed-store calls
   * return undefined without publishing a snapshot.
   */
  function movePost(
    postId: string,
    toIndex: number,
  ): {movedPostId: string} | undefined {
    if (destroyed) return undefined
    const postIds = Object.keys(state.posts)
    const fromIndex = postIds.indexOf(postId)
    if (
      fromIndex < 0 ||
      !Number.isInteger(toIndex) ||
      toIndex < 0 ||
      toIndex >= postIds.length ||
      fromIndex === toIndex
    ) {
      return undefined
    }

    mutateState(s => {
      const entries = Object.entries(s.posts)
      const [entry] = entries.splice(fromIndex, 1)
      entries.splice(toIndex, 0, entry)
      const next: Record<string, types.ThreadPost> = {}
      for (const [id, post] of entries) next[id] = post
      s.posts = next
      markEdited(s)
      return s
    })
    return {movedPostId: postId}
  }

  function removePost(postId: string) {
    if (destroyed) return
    const post = state.posts[postId]
    if (!post || Object.keys(state.posts).length <= 1) return
    for (const item of getMediaItems({media: post.attachments.media})) {
      uploads.forget({mediaId: item.id, abandoned: 'removed'})
    }
    linkResolver.cancel({key: linkKey({postId, target: 'record'})})
    linkResolver.cancel({key: linkKey({postId, target: 'media'})})
    linkResolver.cancel({key: linkKey({postId, target: 'pending-link'})})
    mutateState(s => {
      delete s.posts[postId]
      markEdited(s)
      return s
    })
  }

  /**
   * Adds compatible items to the media slot and starts uploads eagerly.
   * Existing record attachments never block media. Selection filters enforce
   * compatibility and capacity, so `{addedMediaIds}` lists only accepted
   * items (`[]` for a valid no-op). A missing post or a destroyed store
   * returns undefined.
   */
  function addMedia(
    postId: string,
    inputs: types.AddMediaInput[],
  ): {addedMediaIds: string[]} | undefined {
    if (destroyed || !(postId in state.posts)) return undefined
    const post = state.posts[postId]
    const accepted = filterMediaInputs({
      existing: post.attachments.media,
      inputs,
    })
    if (accepted.length === 0) return {addedMediaIds: []}
    const items = accepted.map(input =>
      buildPostMediaItem({input, id: id(), postId}),
    )

    linkResolver.cancel({key: linkKey({postId, target: 'media'})})
    mutateState(s => {
      s.posts[postId] = withMediaItems({
        post,
        items: [...getMediaItems({media: post.attachments.media}), ...items],
      })
      markEdited(s)
      return s
    })
    for (const item of items) startItemUploads({postId, mediaId: item.id})
    return {addedMediaIds: items.map(item => item.id)}
  }

  /**
   * Removes one selected item; use removeMediaAttachment to clear the slot.
   * Self-labels stay while other media remains (see `withMedia`).
   */
  function removeMediaItem(postId: string, mediaId: string) {
    if (destroyed) return
    const post = state.posts[postId]
    if (!post || !findMediaItem({post, mediaId})) return
    const items = getMediaItems({media: post.attachments.media}).filter(
      item => item.id !== mediaId,
    )
    uploads.forget({mediaId, abandoned: 'removed'})
    mutateState(s => {
      s.posts[postId] = withMediaItems({post, items})
      markEdited(s)
      return s
    })
  }

  /** Clears a card or all selected media, cancelling its pending work. */
  function removeMediaAttachment(postId: string) {
    if (destroyed) return
    const post = state.posts[postId]
    if (!post?.attachments.media) return
    linkResolver.cancel({key: linkKey({postId, target: 'media'})})
    for (const item of getMediaItems({media: post.attachments.media})) {
      uploads.forget({mediaId: item.id, abandoned: 'removed'})
    }
    mutateState(s => {
      s.posts[postId] = withMedia({post, media: undefined})
      markEdited(s)
      return s
    })
  }

  function setMediaAltText(postId: string, mediaId: string, altText: string) {
    updateMediaItem({
      postId,
      mediaId,
      dirty: true,
      update: item => (item.altText === altText ? null : {...item, altText}),
    })
  }

  /**
   * Swaps an image's current source for an editor's output, for example a
   * crop. The first replace keeps the previous source as `original`, so later
   * edits crop from it and replace only the edited result; with `undefined`,
   * the item returns to `original` and drops it. Alt text, id, and position
   * stay. Every current-source field is overwritten, so values the new source
   * omits become unknown and the worker resolves them again. That includes
   * `localRefPath`: it moves onto `original` with the bytes it describes, and
   * a reset brings it back.
   *
   * The upload restarts from the new source: the running task is cancelled
   * (its late results are discarded by the task-identity guard), and any
   * prepared output or uploaded blob is dropped so a publish cannot use bytes
   * from before the edit.
   *
   * Returns `{supersededUri}` when an earlier edited source was discarded,
   * for the caller to clean up; the store never deletes or revokes it, nor the
   * original. Returns `undefined` when the item is not a live image. Replacing
   * with the current URI, or resetting an unedited item, changes nothing.
   * Passing the original's own URI is a reset. A change dirties the
   * composition. Drafts do not store `original`, so editing a restored image
   * crops the already-edited file.
   */
  function replaceImageSource(
    postId: string,
    mediaId: string,
    source: types.PostMediaImageSource | undefined,
  ): {supersededUri?: string} | undefined {
    if (destroyed) return undefined
    const item = findMediaItem({post: state.posts[postId], mediaId})
    if (!item || item.kind !== 'image') return undefined

    /* Handing back the original's own URI is a reset, not a second edit. */
    const reset = !source || source.uri === item.original?.uri
    const next = reset ? item.original : source
    if (!next || next.uri === item.uri) return {}

    /* With an original kept, the current source is an edited result. */
    const supersededUri = item.original ? item.uri : undefined
    const original = reset
      ? undefined
      : (item.original ?? {
          uri: item.uri,
          width: item.width,
          height: item.height,
          mimeType: item.mimeType,
          fileSize: item.fileSize,
          localRefPath: item.localRefPath,
        })
    const replaced: types.PostMediaImage = {
      kind: 'image',
      id: item.id,
      postId: item.postId,
      uri: next.uri,
      width: next.width,
      height: next.height,
      altText: item.altText,
      mimeType: next.mimeType,
      fileSize: next.fileSize,
      original,
      localRefPath: next.localRefPath,
      upload: {state: 'pending'},
    }

    uploads.cancel({mediaId})
    updateMediaItem({postId, mediaId, dirty: true, update: () => replaced})
    startMediaUpload({postId, mediaId})
    return {supersededUri}
  }

  /**
   * Replace the editable caption contents of one video, keeping caption
   * state in the store rather than duplicating it in React. Uploads of
   * contents that are kept stay as they are, including failures; dropped
   * contents lose their upload, and new contents start uploading. The
   * video's own upload is never touched. Call with committed edits, not on
   * every keystroke: each new content is uploaded.
   *
   * Languages are trimmed. A blank or duplicate language changes nothing and
   * returns `{ok: false, code}`; every other outcome, including a no-op,
   * returns `{ok: true}`.
   */
  function setVideoCaptions(
    postId: string,
    mediaId: string,
    captions: ReadonlyArray<types.VideoCaption>,
  ): {ok: true} | {ok: false; code: CaptionLanguageErrorCode} {
    if (destroyed) return {ok: true}
    const item = findMediaItem({post: state.posts[postId], mediaId})
    if (!item || item.kind !== 'video') return {ok: true}
    const nextCaptions = captions.map(caption => ({
      lang: caption.lang.trim(),
      content: caption.content,
    }))
    const code = validateCaptionLanguages({captions: nextCaptions})
    if (code) return {ok: false, code}
    if (deepEqual(item.captions, nextCaptions)) return {ok: true}

    const captionUploads = item.captionUploads.filter(upload =>
      nextCaptions.some(caption => isCaptionUploadFor({upload, caption})),
    )
    /*
     * Cancel before publishing: a subscriber may set newer captions and start
     * their uploads, which a later cancel against these captions would kill.
     */
    uploads.cancelCaptions({mediaId, keep: nextCaptions})
    updateMediaItem({
      postId,
      mediaId,
      dirty: true,
      update: () => ({...item, captions: nextCaptions, captionUploads}),
    })
    startCaptionUploads({postId, mediaId})
    return {ok: true}
  }

  /**
   * Retries only currently retryable failures, never active or completed
   * work. A video's file and its captions retry independently: a failed
   * caption never re-uploads an uploaded video, and the other way around.
   */
  function retryMediaUpload(postId: string, mediaId: string) {
    if (destroyed) return
    const item = findMediaItem({post: state.posts[postId], mediaId})
    if (!item || !isRetryableFailedUpload({item})) return

    if (isRetryableFailedFile({item})) {
      uploads.cancel({mediaId})
      updateMediaItem({
        postId,
        mediaId,
        update: current =>
          current.kind === 'gif'
            ? null
            : {...current, upload: {state: 'pending'}},
      })
      startMediaUpload({postId, mediaId, restartReason: 'retry'})
    }
    if (item.kind === 'video') {
      startCaptionUploads({postId, mediaId, retryFailed: true})
    }
  }

  /**
   * Retries each currently eligible failed image/video upload once in thread
   * order, including retryable caption failures, and returns the retried
   * IDs. Candidates are snapshotted before the first retry, then checked
   * against live state so reentrant subscribers cannot restart changed work.
   */
  function retryAllFailedUploads(): {retriedMediaIds: string[]} {
    if (destroyed) return {retriedMediaIds: []}

    const candidates: Array<{postId: string; mediaId: string}> = []
    for (const [postId, post] of Object.entries(state.posts)) {
      for (const item of getMediaItems({media: post.attachments.media})) {
        if (isRetryableFailedUpload({item})) {
          candidates.push({postId, mediaId: item.id})
        }
      }
    }

    const retriedMediaIds: string[] = []
    for (const {postId, mediaId} of candidates) {
      if (destroyed) break
      const item = findMediaItem({post: state.posts[postId], mediaId})
      if (!item || !isRetryableFailedUpload({item})) continue
      retryMediaUpload(postId, mediaId)
      retriedMediaIds.push(mediaId)
    }
    return {retriedMediaIds}
  }

  /**
   * Re-resolve a failed link with the same URI. Only a live, retryable failed
   * slot qualifies. Stale results are dropped before they apply, so a failed
   * slot in live state always belongs to the latest request. Like the
   * original failure, it does not dirty the draft.
   */
  function retryAttachment(postId: string, slot: types.AttachmentSlot) {
    if (destroyed) return
    const post = state.posts[postId]
    const current = post?.attachments[slot]
    if (!post || current?.state !== 'failed' || !current.retryable) return
    const {uri} = current
    const request = linkResolver.resolve({
      key: linkKey({postId, target: slot}),
      uri,
    })
    mutateState(s => {
      const currentPost = s.posts[postId]
      if (!currentPost) return null
      s.posts[postId] =
        slot === 'record'
          ? withRecordAttachment({
              post: currentPost,
              record: {state: 'pending', uri},
            })
          : withMedia({post: currentPost, media: {state: 'pending', uri}})
      return s
    })
    applyLinkResolution({postId, target: slot, uri, request})
  }

  /**
   * Reserve the record or media slot before resolving a URL. Settled values
   * block new candidates; pending/failed candidates can be superseded. An
   * ambiguous URL waits as the pending link instead; see `addPendingLink`.
   */
  function addLink(postId: string, uri: string) {
    if (destroyed) return
    const target = classifyLinkTarget({uri})
    if (target === 'pending-link') {
      addPendingLink({postId, uri})
      return
    }
    const post = state.posts[postId]
    if (!post || post.attachments[target]?.state === 'resolved') return
    const request = linkResolver.resolve({key: linkKey({postId, target}), uri})
    mutateState(s => {
      const currentPost = s.posts[postId]
      if (
        !currentPost ||
        currentPost.attachments[target]?.state === 'resolved'
      ) {
        return null
      }
      if (target === 'record') {
        s.posts[postId] = withRecordAttachment({
          post: currentPost,
          record: {
            state: 'pending',
            uri,
          },
        })
      } else {
        s.posts[postId] = withMedia({
          post: currentPost,
          media: {state: 'pending', uri},
        })
      }
      markEdited(s)
      return s
    })
    applyLinkResolution({postId, target, uri, request})
  }

  /**
   * Direct insertion of a known record replaces only the record slot. A quote
   * of a blocked author lands as the resolver's permanent failure instead.
   */
  function setRecordAttachment(
    postId: string,
    value: types.RecordAttachmentValue,
  ) {
    if (destroyed || !state.posts[postId]) return
    linkResolver.cancel({key: linkKey({postId, target: 'record'})})
    const record = buildRecordAttachment({attachment: value})
    mutateState(s => {
      s.posts[postId] = withRecordAttachment({post: s.posts[postId], record})
      markEdited(s)
      return s
    })
    if (record.state === 'failed') {
      reportLinkResolutionFailure({
        postId,
        slot: 'record',
        code: record.code,
        retryable: record.retryable,
      })
    }
  }

  function removeRecordAttachment(postId: string) {
    if (destroyed) return
    const post = state.posts[postId]
    if (!post?.attachments.record) return
    linkResolver.cancel({key: linkKey({postId, target: 'record'})})
    mutateState(s => {
      s.posts[postId] = withRecordAttachment({post, record: undefined})
      markEdited(s)
      return s
    })
  }

  // Uploads: starting work and applying what current attempts report.

  function startMediaUpload({
    postId,
    mediaId,
    restartReason,
  }: {
    postId: string
    mediaId: string
    restartReason?: VideoRestartReason
  }) {
    if (destroyed) return
    // Read live state: a subscriber may have edited, removed, or retried this item.
    const item = findMediaItem({post: state.posts[postId], mediaId})
    if (!item || item.kind === 'gif' || item.upload.state !== 'pending') return
    try {
      uploads.start({postId, item, restartReason})
    } catch (cause) {
      failMediaStart({postId, mediaId})
      throw cause
    }
  }

  /**
   * An item whose worker threw before starting: marks it failed if it is still
   * pending or uploading, so it isn't left waiting on a task that doesn't
   * exist. Not retryable, since the same worker would throw again.
   * `start-failed` already reported the cause. Mirrors `failCaptionStart`.
   */
  function failMediaStart({
    postId,
    mediaId,
  }: {
    postId: string
    mediaId: string
  }) {
    updateMediaItem({
      postId,
      mediaId,
      update: current => {
        if (current.kind === 'gif') return null
        const {state} = current.upload
        if (state !== 'pending' && state !== 'uploading') return null
        return {
          ...current,
          upload: {
            state: 'failed',
            code: current.kind === 'image' ? 'image-failed' : 'video-failed',
            retryable: false,
          },
        }
      },
    })
  }

  /**
   * Starts an upload for each of a video's current captions that has none.
   * With `retryFailed`, a retryable failed caption starts again too. Reads
   * live state, so it is safe after a subscriber changed the item.
   */
  function startCaptionUploads({
    postId,
    mediaId,
    retryFailed = false,
  }: {
    postId: string
    mediaId: string
    retryFailed?: boolean
  }) {
    const item = findUploadableItem({postId, mediaId})
    if (item?.kind !== 'video') return
    const starting = item.captions.filter(caption => {
      const upload = findCaptionUpload({item, caption})
      return (
        !upload ||
        (retryFailed && upload.state === 'failed' && upload.retryable)
      )
    })
    if (starting.length === 0) return
    updateMediaItem({
      postId,
      mediaId,
      update: current =>
        current.kind === 'video'
          ? {
              ...current,
              captionUploads: [
                ...current.captionUploads.filter(
                  upload =>
                    !starting.some(caption =>
                      isCaptionUploadFor({upload, caption}),
                    ),
                ),
                ...starting.map(caption => ({
                  ...caption,
                  state: 'uploading' as const,
                })),
              ],
            }
          : null,
    })
    /*
     * Marking them notified subscribers, which may have removed the video or
     * edited its captions, so start only captions still live and uploading.
     * A worker that throws synchronously leaves no task behind, so its caption
     * fails instead of claiming work that doesn't exist; the rest still start,
     * and the first throw is rethrown like any eager worker's.
     */
    let thrown: {cause: unknown} | undefined
    for (const caption of starting) {
      const live = findUploadableItem({postId, mediaId})
      if (live?.kind !== 'video') break
      const upload = findCaptionUpload({item: live, caption})
      const isCurrent = live.captions.some(current =>
        isCaptionUploadFor({upload: current, caption}),
      )
      if (!isCurrent || upload?.state !== 'uploading') continue
      try {
        uploads.startCaption({postId, mediaId, caption})
      } catch (cause) {
        failCaptionStart({postId, mediaId, caption})
        thrown ??= {cause}
      }
    }
    if (thrown) throw thrown.cause
  }

  /**
   * A caption whose worker threw before starting: marks it failed if it is
   * still marked uploading. `start-failed` already reported the cause.
   */
  function failCaptionStart({
    postId,
    mediaId,
    caption,
  }: {
    postId: string
    mediaId: string
    caption: types.VideoCaption
  }) {
    updateMediaItem({
      postId,
      mediaId,
      update: current => {
        if (current.kind !== 'video') return null
        const upload = findCaptionUpload({item: current, caption})
        if (upload?.state !== 'uploading') return null
        return {
          ...current,
          captionUploads: current.captionUploads.map(entry =>
            entry === upload
              ? {
                  ...caption,
                  state: 'failed' as const,
                  code: 'caption-failed' as const,
                  retryable: false,
                }
              : entry,
          ),
        }
      },
    })
  }

  /** Starts a new item's eager uploads: its file and, for a video, captions. */
  function startItemUploads({
    postId,
    mediaId,
  }: {
    postId: string
    mediaId: string
  }) {
    startMediaUpload({postId, mediaId})
    startCaptionUploads({postId, mediaId})
  }

  /** Routes what a current upload attempt reports into state and error policy. */
  function applyUploadUpdate(update: UploadUpdate) {
    const {postId, mediaId} = update
    switch (update.type) {
      case 'status':
        applyUploadStatus({postId, mediaId, status: update.status})
        break
      case 'failure':
        applyUploadFailure({
          postId,
          mediaId,
          status: update.status,
          diagnostic: update.diagnostic,
        })
        break
      case 'source-metadata':
        applyMediaSourceMetadata({postId, mediaId, metadata: update.metadata})
        break
      case 'image-compression-result':
        applyImageCompressionResult({
          postId,
          mediaId,
          prepared: update.prepared,
        })
        break
      case 'video-compression-result':
        applyVideoCompressionResult({
          postId,
          mediaId,
          prepared: update.prepared,
        })
        break
      case 'caption-upload':
        applyCaptionUpload({
          postId,
          mediaId,
          upload: update.upload,
          diagnostic: update.diagnostic,
        })
        break
      case 'start-failed':
        reportError(
          {
            source: 'upload',
            code: 'upload-start-failed',
            postId,
            mediaId,
            kind: 'unexpected',
            recovery: 'none',
          },
          update.cause,
        )
        break
    }
  }

  /** Upload progress does not dirty the draft or affect the record attachment. */
  function applyUploadStatus({
    postId,
    mediaId,
    status,
  }: {
    postId: string
    mediaId: string
    status: Exclude<types.UploadStatus, {state: 'failed'}>
  }) {
    if (!findUploadableItem({postId, mediaId})) return
    writeUploadStatus({postId, mediaId, status})
  }

  /** Reports the diagnostic the worker classified, once per new failure. */
  function applyUploadFailure({
    postId,
    mediaId,
    status,
    diagnostic,
  }: {
    postId: string
    mediaId: string
    status: Extract<types.UploadStatus, {state: 'failed'}>
    diagnostic: types.UploadDiagnostic
  }) {
    const found = findUploadableItem({postId, mediaId})
    if (!found) return
    const accepted = writeUploadStatus({postId, mediaId, status})
    if (accepted && found.upload.state !== 'failed') {
      reportError(
        {
          source: 'upload',
          code: status.code,
          postId,
          mediaId,
          kind: diagnostic.kind,
          recovery: status.retryable ? 'retry' : 'edit',
        },
        diagnostic.cause,
      )
    }
  }

  /** The live image or video item, or undefined once it, its post, or the store is gone. */
  function findUploadableItem({
    postId,
    mediaId,
  }: {
    postId: string
    mediaId: string
  }) {
    if (destroyed) return undefined
    const found = findMediaItem({post: state.posts[postId], mediaId})
    return found?.kind === 'gif' ? undefined : found
  }

  /** Publishes the status; false when the item no longer exists. */
  function writeUploadStatus({
    postId,
    mediaId,
    status,
  }: {
    postId: string
    mediaId: string
    status: types.UploadStatus
  }) {
    return updateMediaItem({
      postId,
      mediaId,
      update: current => {
        if (current.kind === 'gif') return null
        return {...current, upload: status}
      },
    })
  }

  /**
   * Store the local compression result as `item.prepared` without replacing
   * the original media source. The planner prefers these dimensions when
   * building the embed. Image dimensions are the compressor's output. This
   * does not mark the upload complete; the uploaded blob is recorded
   * separately through upload status.
   */
  function applyImageCompressionResult({
    postId,
    mediaId,
    prepared,
  }: {
    postId: string
    mediaId: string
    prepared: types.PreparedImage
  }) {
    updateMediaItem({
      postId,
      mediaId,
      update: current =>
        current.kind === 'image' ? {...current, prepared} : null,
    })
  }

  /**
   * Like `applyImageCompressionResult`; video `width`, `height`, and
   * `aspectRatio` are the source's (see `PreparedVideo`).
   */
  function applyVideoCompressionResult({
    postId,
    mediaId,
    prepared,
  }: {
    postId: string
    mediaId: string
    prepared: types.PreparedVideo
  }) {
    updateMediaItem({
      postId,
      mediaId,
      update: current =>
        current.kind === 'video' ? {...current, prepared} : null,
    })
  }

  /**
   * Record the source metadata a worker prepared. It only fills values the
   * current source did not know (`replaceImageSource` resets them with the
   * source it swaps in) and publishes nothing when there is nothing new.
   * Background preparation does not dirty drafts.
   */
  function applyMediaSourceMetadata({
    postId,
    mediaId,
    metadata,
  }: {
    postId: string
    mediaId: string
    metadata: types.ResolvedSourceMetadata
  }) {
    updateMediaItem({
      postId,
      mediaId,
      update: current => {
        if (current.kind === 'gif') return null
        const next = {...current}
        if (!validDimensions(current) && validDimensions(metadata)) {
          next.width = metadata.width
          next.height = metadata.height
        }
        next.mimeType ??= metadata.mimeType
        next.fileSize ??= metadata.fileSize
        if (next.kind === 'video') next.duration ??= metadata.duration
        if (
          next.width === current.width &&
          next.height === current.height &&
          next.mimeType === current.mimeType &&
          next.fileSize === current.fileSize &&
          (next.kind !== 'video' ||
            current.kind !== 'video' ||
            next.duration === current.duration)
        ) {
          return null
        }
        return next
      },
    })
  }

  /**
   * Record a settled caption upload. It applies only while the video still
   * has a caption with exactly the uploaded contents, so a result for edited
   * or removed text is dropped. Reports a new failure once, like media
   * failures. Background work does not dirty the draft.
   */
  function applyCaptionUpload({
    postId,
    mediaId,
    upload,
    diagnostic,
  }: {
    postId: string
    mediaId: string
    upload: Exclude<types.CaptionUpload, {state: 'uploading'}>
    diagnostic?: types.UploadDiagnostic
  }) {
    const item = findUploadableItem({postId, mediaId})
    const previous =
      item?.kind === 'video'
        ? findCaptionUpload({item, caption: upload})
        : undefined
    const accepted = updateMediaItem({
      postId,
      mediaId,
      update: current => {
        if (current.kind !== 'video') return null
        const isCurrent = current.captions.some(caption =>
          isCaptionUploadFor({upload, caption}),
        )
        if (!isCurrent) return null
        return {
          ...current,
          captionUploads: [
            ...current.captionUploads.filter(
              entry => !isCaptionUploadFor({upload: entry, caption: upload}),
            ),
            upload,
          ],
        }
      },
    })
    if (accepted && upload.state === 'failed' && previous?.state !== 'failed') {
      reportError(
        {
          source: 'upload',
          code: upload.code,
          postId,
          mediaId,
          kind: diagnostic?.kind ?? 'unexpected',
          recovery: upload.retryable ? 'retry' : 'edit',
        },
        diagnostic?.cause,
      )
    }
  }

  // Link resolution.

  /**
   * Hold an ambiguous URL (a short link) as the post's pending link, which
   * reserves neither slot, so media can still be added while it resolves. A
   * newer ambiguous URL supersedes the pending link. When both slots
   * already hold settled attachments nothing could land, so it is ignored.
   *
   * Setting, adding, or removing attachments leaves the pending link alone,
   * since its result may still land in the other slot. Removing the post or
   * destroying the store cancels it.
   */
  function addPendingLink({postId, uri}: {postId: string; uri: string}) {
    const post = state.posts[postId]
    if (
      !post ||
      (post.attachments.record?.state === 'resolved' &&
        post.attachments.media?.state === 'resolved')
    ) {
      return
    }
    const request = linkResolver.resolve({
      key: linkKey({postId, target: 'pending-link'}),
      uri,
    })
    mutateState(s => {
      const currentPost = s.posts[postId]
      if (!currentPost) return null
      s.posts[postId] = {...currentPost, pendingLinkUri: uri}
      markEdited(s)
      return s
    })
    applyPendingLinkResolution({postId, uri, request})
  }

  /**
   * Land a pending link's result where its type belongs: a record goes to the
   * record slot and a card to the media slot, but only if that slot is empty
   * or failed. The pending link yields to any candidate already there, pending
   * or resolved, so an explicit or earlier attachment always wins and nothing
   * is cancelled. Record-only failures (quoting disabled, blocked author)
   * land in the record slot under the same rule; any other failure is
   * dropped, since the pending link is internal and has nothing to show. The
   * pending link clears either way.
   *
   * Like slot resolutions, the result applies only while its request is still
   * the pending link's live request and the post still holds this URI.
   */
  function applyPendingLinkResolution({
    postId,
    uri,
    request,
  }: {
    postId: string
    uri: string
    request: LinkRequest
  }) {
    /* No lookup is in flight for an empty or failed slot, so none to cancel. */
    const canLand = ({attachment}: {attachment: {state: string} | undefined}) =>
      !attachment || attachment.state === 'failed'

    void request.result.then(result => {
      if (!result || destroyed) return
      const post = state.posts[postId]
      if (!post || !request.isCurrent() || post.pendingLinkUri !== uri) return
      const {pendingLinkUri: _uri, ...withoutLink} = post
      let next: types.ThreadPost = withoutLink
      let reportedFailure: Extract<LinkResolution, {ok: false}> | undefined
      if (result.ok) {
        const landed = resolvedLinkToAttachment({link: result.link})
        if (canLand({attachment: post.attachments[landed.slot]})) {
          next =
            landed.slot === 'record'
              ? withRecordAttachment({post: next, record: landed.attachment})
              : withMedia({post: next, media: landed.attachment})
        }
      } else if (
        result.code !== 'unknown' &&
        canLand({attachment: post.attachments.record})
      ) {
        next = withRecordAttachment({
          post: next,
          record: {
            state: 'failed',
            uri,
            code: result.code,
            retryable: result.retryable,
          },
        })
        reportedFailure = result
      }
      mutateState(s => {
        s.posts[postId] = next
        return s
      })
      if (reportedFailure) {
        reportLinkResolutionFailure({
          postId,
          slot: 'record',
          code: reportedFailure.code,
          retryable: reportedFailure.retryable,
          cause: reportedFailure.cause,
        })
      }
    })
  }

  /**
   * Apply one reserved destination's resolution. The resolver drops results
   * that were superseded or cancelled, and this attempt's destination, post,
   * and URI are closed over so a result can never be redirected into the
   * other attachment slot; a result for the other slot fails permanently.
   *
   * The resolver's promise settles a microtask before the store applies it,
   * so anything that runs in between (a subscriber removing, replacing, or
   * re-requesting the attachment, even with the same URI) can make the result
   * stale after the resolver vouched for it. The result therefore applies,
   * inside the mutation, only while its request is still the slot's live
   * request and the slot is still pending for this URI.
   */
  function applyLinkResolution({
    postId,
    target,
    uri,
    request,
  }: {
    postId: string
    target: types.AttachmentSlot
    uri: string
    request: LinkRequest
  }) {
    const isStillPending = ({post}: {post: types.ThreadPost | undefined}) => {
      const live = post?.attachments[target]
      return (
        request.isCurrent() && live?.state === 'pending' && live.uri === uri
      )
    }

    const applyFailed = ({
      failure,
      unexpected = false,
    }: {
      failure: Extract<LinkResolution, {ok: false}>
      unexpected?: boolean
    }) => {
      if (destroyed) return
      /*
       * The resolver settles our own cancellations as undefined, so an
       * AbortError here came from the transport (a timeout) and is an
       * ordinary retryable failure. reportError keeps it quiet.
       */
      const {code, retryable, cause} = failure
      const failed = {
        state: 'failed' as const,
        uri,
        // The UI localizes this stable code; raw diagnostics never enter state.
        code,
        retryable,
      }
      const accepted = mutateState(s => {
        const post = s.posts[postId]
        if (!post || !isStillPending({post})) return null
        s.posts[postId] =
          target === 'record'
            ? withRecordAttachment({post, record: failed})
            : withMedia({post, media: failed})
        return s
      })
      if (!accepted) return
      reportLinkResolutionFailure({
        postId,
        slot: target,
        code,
        retryable,
        unexpected,
        cause,
      })
    }

    const applyResolved = ({link}: {link: ResolvedLink}) => {
      if (destroyed) return
      if ((link.type === 'record') !== (target === 'record')) {
        /* Retrying the same URI would resolve to the same type again. */
        applyFailed({
          failure: {
            ok: false,
            code: 'unknown',
            retryable: false,
            cause: new Error('Unexpected attachment type'),
          },
          unexpected: true,
        })
        return
      }
      const landed = resolvedLinkToAttachment({link})
      mutateState(s => {
        const post = s.posts[postId]
        if (!post || !isStillPending({post})) return null
        s.posts[postId] =
          landed.slot === 'record'
            ? withRecordAttachment({post, record: landed.attachment})
            : withMedia({post, media: landed.attachment})
        return s
      })
    }

    void request.result.then(result => {
      if (!result) return
      if (result.ok) applyResolved({link: result.link})
      else applyFailed({failure: result})
    })
  }

  /** One `link-resolution` report for a slot that just entered failed state. */
  function reportLinkResolutionFailure({
    postId,
    slot,
    code,
    retryable,
    unexpected = false,
    cause,
  }: {
    postId: string
    slot: types.AttachmentSlot
    code: LinkResolutionErrorCode
    retryable: boolean
    unexpected?: boolean
    cause?: unknown
  }) {
    reportError(
      {
        source: 'link-resolution',
        code,
        slot,
        postId,
        kind: unexpected
          ? 'unexpected'
          : retryable
            ? 'operational'
            : 'validation',
        recovery: retryable ? 'retry' : 'edit',
      },
      cause,
    )
  }

  // Drafts.

  /**
   * Applies a successful draft save. The draft ID is always adopted, but the
   * composition only becomes clean if no edit landed after the save captured
   * `revision`. Each saved item that still holds the same source gets the
   * local ref its bytes were stored under, so the next save reuses it. Not a
   * user edit; a destroyed store ignores it.
   */
  function acknowledgeDraftSave({
    draftId,
    revision,
    savedMedia,
  }: {
    draftId: string
    revision: number
    savedMedia: ReadonlyArray<{
      mediaId: string
      /** The item source the save read; a replaced source keeps its own ref. */
      uri: string
      localRefPath: string
    }>
  }) {
    mutateState(s => {
      let changed = s.draftId !== draftId
      s.draftId = draftId
      if (s.isDirty && revision === contentRevision) {
        s.isDirty = false
        changed = true
      }
      for (const saved of savedMedia) {
        for (const [postId, post] of Object.entries(s.posts)) {
          const item = findMediaItem({post, mediaId: saved.mediaId})
          if (
            !item ||
            item.kind === 'gif' ||
            item.uri !== saved.uri ||
            item.localRefPath === saved.localRefPath
          ) {
            continue
          }
          s.posts[postId] = withMediaItems({
            post,
            items: getMediaItems({media: post.attachments.media}).map(other =>
              other.id === item.id
                ? {...item, localRefPath: saved.localRefPath}
                : other,
            ),
          })
          changed = true
        }
      }
      return changed ? s : null
    })
  }

  // Lifecycle.

  /** Closing the composer; in-flight video uploads report abandonment. */
  function destroy() {
    teardown({abandoned: 'closed'})
  }

  function teardown(options: {abandoned?: VideoAbandonReason}) {
    destroyed = true
    uploads.destroy(options)
    linkResolver.destroy()
    listeners.clear()
  }

  // Startup.

  /*
   * The initial state is now complete, so start its side effects: eager
   * uploads for initial media and resolution of pending link attachments.
   * This waits until the whole snapshot exists because workers may call back
   * synchronously (the real workers report their first phase before
   * returning), and those callbacks must find every post and item in place.
   */
  try {
    for (const [postId, post] of Object.entries(state.posts)) {
      for (const item of getMediaItems({media: post.attachments.media})) {
        startItemUploads({postId, mediaId: item.id})
      }
      for (const slot of ['record', 'media'] as const) {
        const attachment = post.attachments[slot]
        /* Only a blocked explicit quote starts out failed. */
        if (attachment?.state === 'failed') {
          reportLinkResolutionFailure({
            postId,
            slot,
            code: attachment.code,
            retryable: attachment.retryable,
          })
        }
        if (attachment?.state === 'pending') {
          applyLinkResolution({
            postId,
            target: slot,
            uri: attachment.uri,
            request: linkResolver.resolve({
              key: linkKey({postId, target: slot}),
              uri: attachment.uri,
            }),
          })
        }
      }
      if (post.pendingLinkUri) {
        applyPendingLinkResolution({
          postId,
          uri: post.pendingLinkUri,
          request: linkResolver.resolve({
            key: linkKey({postId, target: 'pending-link'}),
            uri: post.pendingLinkUri,
          }),
        })
      }
    }
  } catch (cause) {
    /*
     * Only synchronous exceptions escaping startup land here, in practice a
     * worker that throws while starting (startMediaUpload has already
     * reported it). Resolver throws, promise rejections, and ordinary upload
     * failures are handled as attachment state by the workers and resolvers
     * and never fail construction.
     *
     * A failed constructor returns no store for the caller to destroy, so
     * tear down here: started upload tasks are cancelled, pending resolutions
     * are invalidated so late results are ignored, and the store goes inert.
     * Cancellation is best effort; compression or requests already in flight
     * may still finish, but their results are discarded. Then rethrow the
     * original error. The user closed nothing, so nothing is abandoned.
     */
    teardown({})
    throw cause
  }

  return {
    /** Share the session's policy with callers; inert after destruction. */
    reportError,
    reportPublished: uploads.reportPublished,
    reportPublishUncertain: uploads.reportPublishUncertain,
    /**
     * The current content revision: it changes with every user edit and
     * nothing else. Read it with `getState` to capture a save.
     */
    getContentRevision() {
      return contentRevision
    },
    acknowledgeDraftSave,
    leaseCompressedVideoFile: uploads.leaseCompressedVideoFile,
    /** User-facing composer commands for editing a thread. */
    actions: {
      setPostText,
      setPostLanguages,
      setPostLabels,
      setPostTags,
      setPostTopic,
      setThreadgateAllowRules,
      setPostgateEmbeddingRules,
      addPost,
      movePost,
      removePost,
      addMedia,
      removeMediaItem,
      removeMediaAttachment,
      setMediaAltText,
      replaceImageSource,
      setVideoCaptions,
      retryMediaUpload,
      retryAllFailedUploads,
      retryAttachment,
      addLink,
      setRecordAttachment,
      removeRecordAttachment,
    },
    /**
     * Test seam for upload state transitions. These call the private writes
     * directly, skipping the upload service's attempt and compression
     * bookkeeping, so they only write state and report errors. Workers report
     * through an `UploadAttempt` instead (see `store/uploads/workers.ts`).
     */
    __internalActions: {
      applyUploadStatus,
      applyUploadFailure,
    },
    destroy,
    getState() {
      return state
    },
    subscribe(listener: () => void) {
      if (destroyed) return () => {}
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

/** Regroup only selected items; record identity is unaffected. */
function withMediaItems({
  post,
  items,
}: {
  post: types.ThreadPost
  items: types.PostMediaItem[]
}): types.ThreadPost {
  const first = items[0]
  if (!first) return withMedia({post, media: undefined})
  switch (first.kind) {
    case 'image':
      return withMedia({
        post,
        media: {
          state: 'resolved',
          kind: 'images',
          items: items.filter(item => item.kind === 'image'),
        },
      })
    case 'video':
    case 'gif':
      return withMedia({
        post,
        media:
          first.kind === 'video'
            ? {state: 'resolved', kind: 'video', item: first}
            : {state: 'resolved', kind: 'gif', item: first},
      })
  }
}

/**
 * All media replacements recompute selection capacity together. Emptying the
 * media slot also clears the post's self-labels, as the existing composer
 * does: they describe media (or a link card), so they must not outlive it onto
 * a text-only post.
 */
function withMedia({
  post,
  media,
}: {
  post: types.ThreadPost
  media: types.MediaAttachment | undefined
}): types.ThreadPost {
  const emptied = !media && !!post.attachments.media
  return {
    ...post,
    ...(emptied && post.labels.length > 0 ? {labels: []} : {}),
    attachments: {...post.attachments, media},
    ...computePostMediaSelectionsRemaining({media}),
  }
}

/**
 * Return a copy of the post with its record attachment slot (post, feed, list,
 * or starter pack, in any resolution state) replaced, or cleared when `record`
 * is undefined.
 */
function withRecordAttachment({
  post,
  record,
}: {
  post: types.ThreadPost
  record: types.RecordAttachment | undefined
}): types.ThreadPost {
  return {...post, attachments: {...post.attachments, record}}
}

/** The slot a resolved link belongs to, and its attachment there. */
function resolvedLinkToAttachment({
  link,
}: {
  link: ResolvedLink
}):
  | {slot: 'record'; attachment: types.RecordAttachment}
  | {slot: 'media'; attachment: types.MediaAttachment} {
  if (link.type === 'record') {
    const {type: _type, ...record} = link
    return {slot: 'record', attachment: {state: 'resolved', ...record}}
  }
  if (link.type === 'external') {
    const {type: _type, ...external} = link
    return {
      slot: 'media',
      attachment: {state: 'resolved', kind: 'external', ...external},
    }
  }
  const {type: _type, ...invite} = link
  return {
    slot: 'media',
    attachment: {state: 'resolved', kind: 'chat-invite', ...invite},
  }
}
