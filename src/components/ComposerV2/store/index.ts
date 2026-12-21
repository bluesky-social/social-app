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
import {
  type ComposerOnError,
  isComposerCancellation,
  reportComposerError,
} from '#/components/ComposerV2/errors'
import {
  createLinkResolver,
  type LinkRequest,
  type LinkResolution,
  type LinkResolutionFailureCode,
} from '#/components/ComposerV2/store/linkResolver'
import {
  createMediaUploads,
  type MediaUploadUpdate,
} from '#/components/ComposerV2/store/mediaUploads'
import type * as types from '#/components/ComposerV2/store/types'
import {type UploadWorkerOverrides} from '#/components/ComposerV2/store/uploads'
import {buildPostMediaItem} from '#/components/ComposerV2/store/utils/buildPostMediaItem'
import {buildRecordAttachment} from '#/components/ComposerV2/store/utils/buildRecordAttachment'
import {buildThreadPost} from '#/components/ComposerV2/store/utils/buildThreadPost'
import {
  buildThreadState,
  cloneSerializable,
} from '#/components/ComposerV2/store/utils/buildThreadState'
import {
  type CaptionLanguageError,
  captionLanguageError,
} from '#/components/ComposerV2/store/utils/captionLanguageError'
import {
  findCaptionUpload,
  hasRetryableCaptionFailure,
  isCaptionUploadFor,
} from '#/components/ComposerV2/store/utils/captionUploads'
import {
  type AttachmentSlot,
  classifyUriTarget,
  type UriTarget,
} from '#/components/ComposerV2/store/utils/classifyUriTarget'
import {computePostMediaSelectionsRemaining} from '#/components/ComposerV2/store/utils/computePostMediaSelectionsRemaining'
import {filterMediaInputs} from '#/components/ComposerV2/store/utils/filterMediaInputs'
import {getMediaItems} from '#/components/ComposerV2/store/utils/getMediaItems'
import {validDimensions} from '#/components/ComposerV2/store/utils/validDimensions'
import {type AnalyticsContextType} from '#/analytics'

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

/** One isolated thread composition session, independent of React. */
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
   * real worker to run it with fake dependencies.
   */
  __uploadWorkers?: UploadWorkerOverrides
}) {
  const id = __createId ?? nanoid
  const postDefaultLanguages = [...defaultLanguages]
  let destroyed = false
  /**
   * A report raised while `onError` is running is dropped, so a policy
   * callback that calls back into the store cannot recurse.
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

  const uploads = createMediaUploads({
    pdsClient,
    pdsUrl,
    metric: analytics.metric,
    onUpdate: applyMediaUploadUpdate,
    __uploadWorkers,
  })
  const linkResolver = createLinkResolver({resolvers, resolve: __resolveLink})
  /**
   * One resolver key per post and destination (a slot or the link lane), so
   * destinations never supersede each other.
   */
  const linkKey = (postId: string, target: UriTarget) => `${target}:${postId}`

  /**
   * Actions replace touched posts and mutate only this shallow working copy.
   * Returning null preserves the current snapshot and skips notification.
   */
  function mutateState(fn: (s: types.ThreadState) => types.ThreadState | null) {
    if (destroyed) return
    const next = fn({...state, posts: {...state.posts}})
    if (next === null) return
    state = next
    for (const listener of listeners) listener()
  }

  function setPostText(postId: string, text: string) {
    mutateState(s => {
      const post = s.posts[postId]
      if (!post || post.text === text) return null
      s.posts[postId] = {...post, text}
      s.isDirty = true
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
      s.isDirty = true
      return s
    })
  }

  function setPostLabels(postId: string, labels: string[]) {
    mutateState(s => {
      const post = s.posts[postId]
      if (!post) return null
      if (deepEqual(post.labels, labels)) return null
      s.posts[postId] = {...post, labels: [...labels]}
      s.isDirty = true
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
      s.isDirty = true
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
      s.isDirty = true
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
      s.isDirty = true
      return s
    })
  }

  /** Adds a post and returns its ID only when the insertion succeeds. */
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
      s.isDirty = true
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
      s.isDirty = true
      return s
    })
    return {movedPostId: postId}
  }

  function removePost(postId: string) {
    mutateState(s => {
      if (Object.keys(s.posts).length <= 1 || !(postId in s.posts)) return null
      for (const item of getMediaItems({
        media: s.posts[postId].attachments.media,
      })) {
        uploads.forget({mediaId: item.id, abandoned: 'removed'})
      }
      linkResolver.cancel({key: linkKey(postId, 'record')})
      linkResolver.cancel({key: linkKey(postId, 'media')})
      linkResolver.cancel({key: linkKey(postId, 'link')})
      delete s.posts[postId]
      s.isDirty = true
      return s
    })
  }

  /**
   * Adds compatible items to the media slot and starts uploads eagerly.
   * Existing record attachments never block media. Returns accepted IDs in
   * `{addedMediaIds}` when the target post exists.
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

    linkResolver.cancel({key: linkKey(postId, 'media')})
    mutateState(s => {
      s.posts[postId] = replacePostMediaItems(post, [
        ...getMediaItems({media: post.attachments.media}),
        ...items,
      ])
      s.isDirty = true
      return s
    })
    for (const item of items) startItemUploads(postId, item.id)
    return {addedMediaIds: items.map(item => item.id)}
  }

  /** Removes one selected item; use removeMediaAttachment to clear the slot. */
  function removeMedia(postId: string, mediaId: string) {
    mutateState(s => {
      const post = s.posts[postId]
      if (!post) return null
      const items = getMediaItems({media: post.attachments.media})
      const next = items.filter(item => item.id !== mediaId)
      if (next.length === items.length) return null
      uploads.forget({mediaId, abandoned: 'removed'})
      s.posts[postId] = replacePostMediaItems(post, next)
      s.isDirty = true
      return s
    })
  }

  /** Clears a card or all selected media, cancelling its pending work. */
  function removeMediaAttachment(postId: string) {
    mutateState(s => {
      const post = s.posts[postId]
      if (!post || !post.attachments.media) return null
      linkResolver.cancel({key: linkKey(postId, 'media')})
      for (const item of getMediaItems({media: post.attachments.media})) {
        uploads.forget({mediaId: item.id, abandoned: 'removed'})
      }
      s.posts[postId] = replacePostMedia(post, undefined)
      s.isDirty = true
      return s
    })
  }

  function updateMediaAltText(
    postId: string,
    mediaId: string,
    altText: string,
  ) {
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
   * Passing the original's own URI is a reset.
   */
  function replaceImageSource(
    postId: string,
    mediaId: string,
    source: types.PostMediaImageSource | undefined,
  ): {supersededUri?: string} | undefined {
    if (destroyed) return undefined
    const post = state.posts[postId]
    if (!post) return undefined
    const items = getMediaItems({media: post.attachments.media})
    const item = items.find(m => m.id === mediaId)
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
    startMediaUpload(postId, mediaId)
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
  ): {ok: true} | {ok: false; code: CaptionLanguageError} {
    if (destroyed) return {ok: true}
    const post = state.posts[postId]
    if (!post) return {ok: true}
    const item = getMediaItems({media: post.attachments.media}).find(
      m => m.id === mediaId,
    )
    if (!item || item.kind !== 'video') return {ok: true}
    const nextCaptions = captions.map(caption => ({
      lang: caption.lang.trim(),
      content: caption.content,
    }))
    const code = captionLanguageError({captions: nextCaptions})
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
    let published = false
    mutateState(s => {
      const post = s.posts[postId]
      if (!post) return null
      const items = getMediaItems({media: post.attachments.media})
      const current = items.find(item => item.id === mediaId)
      if (!current) return null
      const next = update(current)
      if (!next) return null
      s.posts[postId] = replacePostMediaItems(
        post,
        items.map(item => (item.id === mediaId ? next : item)),
      )
      if (dirty) s.isDirty = true
      published = true
      return s
    })
    return published
  }

  /** Regroup only selected items; record identity is unaffected. */
  function replacePostMediaItems(
    post: types.ThreadPost,
    items: types.PostMediaItem[],
  ): types.ThreadPost {
    const first = items[0]
    if (!first) return replacePostMedia(post, undefined)
    switch (first.kind) {
      case 'image':
        return replacePostMedia(post, {
          state: 'resolved',
          kind: 'images',
          items: items.filter(item => item.kind === 'image'),
        })
      case 'video':
      case 'gif':
        return replacePostMedia(
          post,
          first.kind === 'video'
            ? {state: 'resolved', kind: 'video', item: first}
            : {state: 'resolved', kind: 'gif', item: first},
        )
    }
  }

  /**
   * All media replacements recompute selection capacity together. Emptying
   * the media slot also clears the post's self-labels, as the existing
   * composer does: they describe media (or a link card), so they must not
   * outlive it onto a text-only post.
   */
  function replacePostMedia(
    post: types.ThreadPost,
    media: types.MediaAttachment | undefined,
  ): types.ThreadPost {
    const emptied = !media && !!post.attachments.media
    return {
      ...post,
      ...(emptied && post.labels.length > 0 ? {labels: []} : {}),
      attachments: {...post.attachments, media},
      ...computePostMediaSelectionsRemaining({media}),
    }
  }

  /**
   * Retries only currently retryable failures, never active or completed
   * work. A video's file and its captions retry independently: a failed
   * caption never re-uploads an uploaded video, and the other way around.
   */
  function retryMediaUpload(postId: string, mediaId: string) {
    if (destroyed) return
    const post = state.posts[postId]
    if (!post) return
    const items = getMediaItems({media: post.attachments.media})
    const item = items.find(m => m.id === mediaId)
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
      startMediaUpload(postId, mediaId, 'retry')
    }
    if (item.kind === 'video') {
      startCaptionUploads({postId, mediaId, retryFailed: true})
    }
  }

  /**
   * Retries each currently eligible failed image/video upload once in thread
   * order. Candidates are snapshotted before the first retry, then checked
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
      const post = state.posts[postId]
      const item = post
        ? getMediaItems({media: post.attachments.media}).find(
            media => media.id === mediaId,
          )
        : undefined
      if (!item || !isRetryableFailedUpload({item})) continue
      retryMediaUpload(postId, mediaId)
      retriedMediaIds.push(mediaId)
    }
    return {retriedMediaIds}
  }

  function startMediaUpload(
    postId: string,
    mediaId: string,
    restartReason?: VideoRestartReason,
  ) {
    if (destroyed) return
    const post = state.posts[postId]
    if (!post) return
    // Read live state: a subscriber may have edited, removed, or retried this item.
    const item = getMediaItems({media: post.attachments.media}).find(
      m => m.id === mediaId,
    )
    if (!item || item.kind === 'gif' || item.upload.state !== 'pending') return
    uploads.start({postId, item, restartReason})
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
  function startItemUploads(postId: string, mediaId: string) {
    startMediaUpload(postId, mediaId)
    startCaptionUploads({postId, mediaId})
  }

  /** Routes what a current upload attempt reports into state and error policy. */
  function applyMediaUploadUpdate(update: MediaUploadUpdate) {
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
        applyMediaSourceMetadata(postId, mediaId, update.metadata)
        break
      case 'image-compression-result':
        applyImageCompressionResult(postId, mediaId, update.prepared)
        break
      case 'video-compression-result':
        applyVideoCompressionResult(postId, mediaId, update.prepared)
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
    const post = state.posts[postId]
    if (destroyed || !post) return undefined
    const found = getMediaItems({media: post.attachments.media}).find(
      item => item.id === mediaId,
    )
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
  function applyImageCompressionResult(
    postId: string,
    mediaId: string,
    prepared: types.PreparedImage,
  ) {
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
  function applyVideoCompressionResult(
    postId: string,
    mediaId: string,
    prepared: types.PreparedVideo,
  ) {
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
  function applyMediaSourceMetadata(
    postId: string,
    mediaId: string,
    metadata: types.ResolvedSourceMetadata,
  ) {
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
    let previous: types.CaptionUpload | undefined
    const accepted = updateMediaItem({
      postId,
      mediaId,
      update: current => {
        if (current.kind !== 'video') return null
        const isCurrent = current.captions.some(caption =>
          isCaptionUploadFor({upload, caption}),
        )
        if (!isCurrent) return null
        previous = findCaptionUpload({item: current, caption: upload})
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

  /**
   * Re-resolve a failed link with the same URI. Only a live, retryable failed
   * slot qualifies. Stale results are dropped before they apply, so a failed
   * slot in live state always belongs to the latest request. Like the
   * original failure, it does not dirty the draft.
   */
  function retryAttachment(postId: string, slot: AttachmentSlot) {
    if (destroyed) return
    const post = state.posts[postId]
    const current = post?.attachments[slot]
    if (!post || current?.state !== 'failed' || !current.retryable) return
    const {uri} = current
    const request = linkResolver.resolve({key: linkKey(postId, slot), uri})
    mutateState(s => {
      const currentPost = s.posts[postId]
      if (!currentPost) return null
      s.posts[postId] =
        slot === 'record'
          ? replaceRecordAttachment(currentPost, {state: 'pending', uri})
          : replacePostMedia(currentPost, {state: 'pending', uri})
      return s
    })
    applyResolution({postId, target: slot, uri, request})
  }

  /**
   * Reserve the record or media slot before resolving a URL. Settled values
   * block new candidates; pending/failed candidates can be superseded. An
   * ambiguous URL waits in the link lane instead; see `addPendingLink`.
   */
  function addUri(postId: string, uri: string) {
    if (destroyed) return
    const target = classifyUriTarget({uri})
    if (target === 'link') {
      addPendingLink(postId, uri)
      return
    }
    const post = state.posts[postId]
    if (!post || post.attachments[target]?.state === 'resolved') return
    const request = linkResolver.resolve({key: linkKey(postId, target), uri})
    mutateState(s => {
      const currentPost = s.posts[postId]
      if (
        !currentPost ||
        currentPost.attachments[target]?.state === 'resolved'
      ) {
        return null
      }
      if (target === 'record') {
        s.posts[postId] = replaceRecordAttachment(currentPost, {
          state: 'pending',
          uri,
        })
      } else {
        s.posts[postId] = replacePostMedia(currentPost, {state: 'pending', uri})
      }
      s.isDirty = true
      return s
    })
    applyResolution({postId, target, uri, request})
  }

  /**
   * Hold an ambiguous URL (a short link) in the post's internal link lane,
   * which reserves neither slot, so media can still be added while it
   * resolves. A newer ambiguous URL supersedes the lane. When both slots
   * already hold settled attachments nothing could land, so it is ignored.
   */
  function addPendingLink(postId: string, uri: string) {
    const post = state.posts[postId]
    if (
      !post ||
      (post.attachments.record?.state === 'resolved' &&
        post.attachments.media?.state === 'resolved')
    ) {
      return
    }
    const request = linkResolver.resolve({key: linkKey(postId, 'link'), uri})
    mutateState(s => {
      const currentPost = s.posts[postId]
      if (!currentPost) return null
      s.posts[postId] = {...currentPost, pendingLinkUri: uri}
      s.isDirty = true
      return s
    })
    applyPendingLinkResolution({postId, uri, request})
  }

  /**
   * Land a link lane result where its type belongs: a record goes to the
   * record slot and a card to the media slot, but only if that slot is empty
   * or failed. The lane yields to any candidate already there, pending or
   * resolved, so an explicit or earlier attachment always wins and nothing
   * is cancelled. Record-only failures (quoting disabled, blocked author)
   * land in the record slot under the same rule; any other failure is
   * dropped, since the lane is internal and has nothing to show. The lane
   * clears either way.
   *
   * Like slot resolutions, the result applies only while its request is still
   * the lane's live request and the lane still holds this URI.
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
    const canLand = (attachment: {state: string} | undefined) =>
      !attachment || attachment.state === 'failed'

    void request.result.then(result => {
      if (!result || destroyed) return
      let reportedFailure: Extract<LinkResolution, {ok: false}> | undefined
      mutateState(s => {
        const post = s.posts[postId]
        if (!post || !request.isCurrent() || post.pendingLinkUri !== uri) {
          return null
        }
        const {pendingLinkUri: _uri, ...withoutLink} = post
        let next: types.ThreadPost = withoutLink
        if (result.ok) {
          const landed = resolvedLinkToAttachment({link: result.link})
          if (canLand(post.attachments[landed.slot])) {
            next =
              landed.slot === 'record'
                ? replaceRecordAttachment(next, landed.attachment)
                : replacePostMedia(next, landed.attachment)
          }
        } else if (
          result.code !== 'unknown' &&
          canLand(post.attachments.record)
        ) {
          next = replaceRecordAttachment(next, {
            state: 'failed',
            uri,
            code: result.code,
            retryable: result.retryable,
          })
          reportedFailure = result
        }
        s.posts[postId] = next
        return s
      })
      if (reportedFailure) {
        reportResolutionFailure({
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
  function applyResolution({
    postId,
    target,
    uri,
    request,
  }: {
    postId: string
    target: AttachmentSlot
    uri: string
    request: LinkRequest
  }) {
    const isStillPending = (post: types.ThreadPost | undefined) => {
      const live = post?.attachments[target]
      return (
        request.isCurrent() && live?.state === 'pending' && live.uri === uri
      )
    }

    const applyFailed = (
      failure: Extract<LinkResolution, {ok: false}>,
      unexpected = false,
    ) => {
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
      let accepted = false
      mutateState(s => {
        const post = s.posts[postId]
        if (!post || !isStillPending(post)) return null
        s.posts[postId] =
          target === 'record'
            ? replaceRecordAttachment(post, failed)
            : replacePostMedia(post, failed)
        accepted = true
        return s
      })
      if (!accepted) return
      reportResolutionFailure({
        postId,
        slot: target,
        code,
        retryable,
        unexpected,
        cause,
      })
    }

    const applyResolved = (link: ResolvedLink) => {
      if (destroyed) return
      if ((link.type === 'record') !== (target === 'record')) {
        /* Retrying the same URI would resolve to the same type again. */
        applyFailed(
          {
            ok: false,
            code: 'unknown',
            retryable: false,
            cause: new Error('Unexpected attachment type'),
          },
          true,
        )
        return
      }
      const landed = resolvedLinkToAttachment({link})
      mutateState(s => {
        const post = s.posts[postId]
        if (!post || !isStillPending(post)) return null
        s.posts[postId] =
          landed.slot === 'record'
            ? replaceRecordAttachment(post, landed.attachment)
            : replacePostMedia(post, landed.attachment)
        return s
      })
    }

    void request.result.then(result => {
      if (!result) return
      if (result.ok) applyResolved(result.link)
      else applyFailed(result)
    })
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
    linkResolver.cancel({key: linkKey(postId, 'record')})
    const record = buildRecordAttachment({attachment: value})
    mutateState(s => {
      s.posts[postId] = replaceRecordAttachment(s.posts[postId], record)
      s.isDirty = true
      return s
    })
    if (record.state === 'failed') {
      reportResolutionFailure({
        postId,
        slot: 'record',
        code: record.code,
        retryable: record.retryable,
      })
    }
  }

  /** One `uri-resolution` report for a slot that just entered failed state. */
  function reportResolutionFailure({
    postId,
    slot,
    code,
    retryable,
    unexpected = false,
    cause,
  }: {
    postId: string
    slot: AttachmentSlot
    code: LinkResolutionFailureCode
    retryable: boolean
    unexpected?: boolean
    cause?: unknown
  }) {
    reportError(
      {
        source: 'uri-resolution',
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

  function removeRecordAttachment(postId: string) {
    mutateState(s => {
      const post = s.posts[postId]
      if (!post || !post.attachments.record) return null
      linkResolver.cancel({key: linkKey(postId, 'record')})
      s.posts[postId] = replaceRecordAttachment(post, undefined)
      s.isDirty = true
      return s
    })
  }

  /**
   * Return a copy of the post with its record attachment slot (post, feed,
   * list, or starter pack, in any resolution state) replaced, or cleared when
   * `record` is undefined.
   */
  function replaceRecordAttachment(
    post: types.ThreadPost,
    record: types.RecordAttachment | undefined,
  ): types.ThreadPost {
    return {...post, attachments: {...post.attachments, record}}
  }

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

  /*
   * The initial state is now complete, so start its side effects: eager
   * uploads for initial media and resolution of pending URI attachments.
   * This waits until the whole snapshot exists because workers may call back
   * synchronously (the real workers report their first phase before
   * returning), and those callbacks must find every post and item in place.
   */
  try {
    for (const [postId, post] of Object.entries(state.posts)) {
      for (const item of getMediaItems({media: post.attachments.media})) {
        startItemUploads(postId, item.id)
      }
      for (const slot of ['record', 'media'] as const) {
        const attachment = post.attachments[slot]
        /* Only a blocked explicit quote starts out failed. */
        if (attachment?.state === 'failed') {
          reportResolutionFailure({
            postId,
            slot,
            code: attachment.code,
            retryable: attachment.retryable,
          })
        }
        if (attachment?.state === 'pending') {
          applyResolution({
            postId,
            target: slot,
            uri: attachment.uri,
            request: linkResolver.resolve({
              key: linkKey(postId, slot),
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
            key: linkKey(postId, 'link'),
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
    /** User-facing composer commands for editing a thread. */
    actions: {
      setPostText,
      setPostLanguages,
      setPostLabels,
      setPostTags,
      setThreadgateAllowRules,
      setPostgateEmbeddingRules,
      addPost,
      movePost,
      removePost,
      addMedia,
      removeMedia,
      removeMediaAttachment,
      updateMediaAltText,
      replaceImageSource,
      setVideoCaptions,
      retryMediaUpload,
      retryAllFailedUploads,
      retryAttachment,
      addUri,
      setRecordAttachment,
      removeRecordAttachment,
    },
    /**
     * Internal/test seam for exercising upload state transitions. UI callers
     * must use the upload workers rather than mutating status directly.
     */
    internalActions: {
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
