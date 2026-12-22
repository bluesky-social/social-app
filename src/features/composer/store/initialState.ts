import {isQuoteAuthorBlocked} from '#/features/composer/store/linkResolver'
import {
  buildPostMediaItem,
  computePostMediaSelectionsRemaining,
  MAX_IMAGES_PER_POST,
} from '#/features/composer/store/media'
import {
  type MediaAttachment,
  type MediaAttachmentInput,
  type RecordAttachment,
  type RecordAttachmentValue,
  type ThreadPost,
  type ThreadPostInitialState,
  type ThreadState,
  type ThreadStoreInitialState,
} from '#/features/composer/store/types'

/**
 * Build the store-owned snapshot before any upload or link resolution starts.
 * Adapters may share source gate values; editable gate data is copied here so
 * later caller mutations cannot affect live state. An empty image list creates
 * no attachment, and more than ten initial images throw rather than truncate.
 */
export function buildThreadState({
  input,
  createId,
  defaultLanguages,
}: {
  input: ThreadStoreInitialState
  createId: () => string
  /** Languages for initial posts that have none; see `createThreadStore`. */
  defaultLanguages: readonly string[]
}): ThreadState {
  const posts: ThreadState['posts'] = {}
  for (const postInput of input.posts?.length ? input.posts : [{}]) {
    const postId = createId()
    posts[postId] = buildThreadPost({
      postId,
      createId,
      defaultLanguages,
      input: postInput,
    })
  }
  return {
    posts,
    replyTo: input.replyTo
      ? {
          ...input.replyTo,
          langs: [...input.replyTo.langs],
          author: cloneSerializable({value: input.replyTo.author}),
          embed: input.replyTo.embed
            ? cloneSerializable({value: input.replyTo.embed})
            : undefined,
        }
      : undefined,
    threadgateAllowRules: input.threadgateAllowRules
      ? input.threadgateAllowRules.map(rule => cloneSerializable({value: rule}))
      : input.threadgateAllowRules,
    postgateEmbeddingRules: (input.postgateEmbeddingRules ?? []).map(rule =>
      cloneSerializable({value: rule}),
    ),
    draftId: input.draftId,
    isDirty: input.isDirty ?? false,
  }
}

export function cloneSerializable<T>({value}: {value: T}): T {
  if (Array.isArray(value)) {
    return value.map(item => cloneSerializable({value: item})) as T
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        cloneSerializable({value: item}),
      ]),
    ) as T
  }
  return value
}

/** Build the first snapshot directly, without actions or background work. */
export function buildThreadPost({
  postId,
  createId,
  defaultLanguages,
  input = {},
}: {
  postId: string
  createId: () => string
  /** Used when the input has no languages, or an empty list. */
  defaultLanguages: readonly string[]
  input?: ThreadPostInitialState
}): ThreadPost {
  const recordInput = input.attachments?.record
  const media = buildMedia({
    input: input.attachments?.media,
    postId,
    createId,
  })
  return {
    text: input.text ?? '',
    langs: [...(input.langs?.length ? input.langs : defaultLanguages)],
    labels: [...(input.labels ?? [])],
    tags: [...(input.tags ?? [])],
    ...(input.topic ? {topic: input.topic} : {}),
    attachments: {
      record: !recordInput
        ? undefined
        : recordInput.kind === 'link'
          ? {state: 'pending', uri: recordInput.uri}
          : buildRecordAttachment({attachment: recordInput}),
      media,
    },
    ...(input.pendingLinkUri ? {pendingLinkUri: input.pendingLinkUri} : {}),
    ...computePostMediaSelectionsRemaining({media}),
  }
}

function buildMedia({
  input,
  postId,
  createId,
}: {
  input: MediaAttachmentInput | undefined
  postId: string
  createId: () => string
}): MediaAttachment | undefined {
  if (!input) return undefined
  switch (input.kind) {
    case 'link':
      return {state: 'pending', uri: input.uri}
    case 'images':
      /* Unlike picker overflow, invalid normalized input must not lose data. */
      if (input.items.length > MAX_IMAGES_PER_POST) {
        throw new RangeError(
          `Initial media exceeds ${MAX_IMAGES_PER_POST} images`,
        )
      }
      if (input.items.length === 0) return undefined
      return {
        state: 'resolved',
        kind: 'images',
        items: input.items.map(item =>
          buildPostMediaItem({
            input: {...item, kind: 'image'},
            postId,
            id: createId(),
          }),
        ),
      }
    case 'video':
      return {
        state: 'resolved',
        kind: 'video',
        item: buildPostMediaItem({
          input: {...input.item, kind: 'video'},
          postId,
          id: createId(),
        }),
      }
    case 'gif':
      return {
        state: 'resolved',
        kind: 'gif',
        item: buildPostMediaItem({
          input: {...input.item, kind: 'gif'},
          postId,
          id: createId(),
        }),
      }
    case 'external':
      return {
        state: 'resolved',
        ...input,
        associatedRefs: input.associatedRefs?.map(ref => ({...ref})),
      }
    case 'chat-invite':
      return {state: 'resolved', ...input}
  }
}

/**
 * The slot state for an already-resolved record. A post the link resolver
 * would refuse becomes the same permanent failure: quoting disabled by its
 * author (checked first, as the resolver does), or an author blocked in
 * either direction. So no path can attach a quote the resolver would refuse.
 */
export function buildRecordAttachment({
  attachment,
}: {
  attachment: RecordAttachmentValue
}): RecordAttachment {
  if (attachment.kind === 'post') {
    /* Appview responses skip schema validation, so tolerate missing fields. */
    const code = attachment.view?.viewer?.embeddingDisabled
      ? 'embedding-disabled'
      : isQuoteAuthorBlocked({post: attachment.view})
        ? 'quote-author-blocked'
        : undefined
    if (code) {
      return {
        state: 'failed',
        uri: attachment.record.uri,
        code,
        retryable: false,
      }
    }
  }
  return {state: 'resolved', ...attachment, record: {...attachment.record}}
}
