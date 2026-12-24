/*
 * Source adapters: turn a composer intent or a loaded draft into
 * `ThreadStoreInitialState`. Neither constructs a store, dispatches edits,
 * loads/saves/deletes draft files, resolves remote views, reads media, or
 * starts uploads; the upload workers prepare every source. Runtime IDs, task
 * state, moderation objects, and shell callbacks never enter the output.
 *
 * Supplied resolved views are trusted for the session: only missing data is
 * resolved later, and nothing is force-refreshed before publishing.
 */
import {AtUri} from '@atproto/syntax'
import {RichText} from '@bsky/sdk/richtext'

import {insertMentionAt} from '#/lib/strings/mention-manip'
import {
  parsePostAtUri,
  postUriToRelativePath,
  toBskyAppUrl,
} from '#/lib/strings/url-helpers'
import {type ComposerOpts} from '#/state/shell/composer'
import {suggestLinkCardUri} from '#/view/com/composer/text-input/text-input-util'
import {
  type ComposerOnError,
  isComposerCancellation,
  reportComposerError,
} from '#/features/composer/errorReporting'
import {classifyLinkTarget} from '#/features/composer/store/classifyLinkTarget'
import {
  MAX_IMAGES_PER_POST,
  validDimensions,
} from '#/features/composer/store/media'
import {
  type MediaAttachmentInput,
  type PostMediaImageInput,
  type PostMediaVideoInput,
  type RecordAttachmentInput,
  type ThreadReplyTarget,
  type ThreadStoreInitialState,
} from '#/features/composer/store/types'
import {type Gif} from '#/features/gifPicker/types'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

const TENOR_HOSTNAME = 'media.tenor.com'
const KLIPY_HOSTNAME = 'static.klipy.com'

export type ComposerAdapterErrorCode =
  | 'conflicting-explicit-media'
  | 'conflicting-attachments'
  | 'oversized-images'
  | 'unsupported-gallery-entry'
  | 'unsupported-record'
  | 'unsupported-labels'
  | 'unsupported-edit'

/**
 * A stable, source-local error for input that cannot be represented by the
 * composer.
 */
export class ComposerAdapterError extends Error {
  constructor(
    readonly code: ComposerAdapterErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'ComposerAdapterError'
  }
}

/*
 * Neither adapter reads media. Sources pass through with the metadata they
 * already carry, and the upload workers resolve anything missing.
 */
export type AdapterOptions = {
  /** Omit when an owning caller reports the initialization rejection instead. */
  onError?: ComposerOnError
  /** Defaults used for a new composition; drafts use their own saved values. */
  postInteractionSettings?: app.bsky.actor.defs.PostInteractionSettingsPref
}

export type DraftToInitialStateInput = AdapterOptions & {
  draftId: string
  draft: app.bsky.draft.defs.Draft
  /**
   * Local ref paths mapped to the URIs draft storage loaded: native file URIs,
   * or web object URLs. The caller owns them and must keep them readable for
   * the store's lifetime, because upload retries read the source again.
   */
  loadedMedia: ReadonlyMap<string, string>
}

/**
 * Convert an open-composer intent into the source-independent composer input.
 *
 * A video intent has no MIME type or duration in the shell contract. The
 * adapter passes the source through and the video worker resolves the missing
 * metadata, so the source is not probed twice. It still returns a promise, and
 * rejects rather than throws, so callers can treat both adapters alike.
 *
 * Nonempty explicit text wins over mention-generated text, and is kept
 * exactly. Explicit images plus a video are rejected. At most one record URL
 * and one card URL are detected from the text, and explicit quote or media
 * wins over a detected candidate. A short link that would be the card becomes
 * the pending link instead; see `detectInitialLinks`.
 *
 * The quote comes from `quote` (an already-resolved view, never refetched),
 * then `quoteUri` (resolved by the store), then a post URL detected in the
 * text. A quote that cannot be resolved stays in the record slot as a failed
 * attachment; it is not dropped with a toast as in the legacy composer. A
 * quote of a blocked author fails as `quote-author-blocked`, or as
 * `post-not-found` when the appview hides the post.
 *
 * The reply parent becomes a moderation-free preview; no thread root is
 * fabricated and no reply is inferred from a quote. Gate defaults come from
 * `postInteractionSettings`. An initial `topic` is kept in state whatever the
 * topics gate; the planner's `includeTopics` decides whether it is written.
 * Callbacks such as `onPost`, logging context, and auth checks stay with the
 * shell caller.
 *
 * An `editPost` intent is rejected with `unsupported-edit`, so an edit never
 * silently becomes a new post. Editing lives in `#/features/editPost`; the
 * shell routes edit intents to its `EditPostComposer` instead.
 */
export function composerOptsToInitialState(
  args: AdapterOptions & {
    composerOpts: ComposerOpts
  },
): Promise<ThreadStoreInitialState> {
  return new Promise<ThreadStoreInitialState>(resolve =>
    resolve(composerOptsToInitialStateSync(args)),
  )
}

/**
 * Synchronous form of {@link composerOptsToInitialState}, for a shell that
 * must render the composer in its first frame. Throws, after reporting, where
 * the async form rejects.
 */
export function composerOptsToInitialStateSync({
  composerOpts,
  ...options
}: AdapterOptions & {
  composerOpts: ComposerOpts
}): ThreadStoreInitialState {
  try {
    return normalizeComposerOpts({composerOpts, ...options})
  } catch (cause) {
    reportInitializationError({onError: options.onError, cause})
    throw cause
  }
}

function normalizeComposerOpts({
  composerOpts: opts,
  postInteractionSettings,
}: AdapterOptions & {
  composerOpts: ComposerOpts
}): ThreadStoreInitialState {
  if (opts.editPost) {
    throw new ComposerAdapterError(
      'unsupported-edit',
      'Composer intent edits a post; route it to the edit composer instead',
    )
  }
  const imageUris = opts.imageUris?.length ? opts.imageUris : undefined
  if (imageUris && opts.videoUri) {
    throw new ComposerAdapterError(
      'conflicting-explicit-media',
      'Composer intent contains both images and video',
    )
  }
  if (imageUris && imageUris.length > MAX_IMAGES_PER_POST) {
    throw new ComposerAdapterError(
      'oversized-images',
      'Composer intent contains too many images',
    )
  }

  const text = opts.text
    ? opts.text
    : opts.mention
      ? insertMentionAt(
          `@${opts.mention}`,
          opts.mention.length + 1,
          `${opts.mention}`,
        )
      : ''

  const explicitMedia = imageUris
    ? ({
        kind: 'images',
        items: imageUris.map(image => ({
          uri: image.uri,
          width: image.width,
          height: image.height,
          altText: image.altText,
        })),
      } satisfies MediaAttachmentInput)
    : opts.videoUri
      ? ({
          kind: 'video',
          item: {
            uri: opts.videoUri.uri,
            width: opts.videoUri.width,
            height: opts.videoUri.height,
          },
        } satisfies MediaAttachmentInput)
      : undefined

  const explicitRecord = opts.quote
    ? ({
        kind: 'post',
        record: {uri: opts.quote.uri, cid: opts.quote.cid},
        view: opts.quote,
      } satisfies RecordAttachmentInput)
    : quoteUriToRecordInput({quoteUri: opts.quoteUri})

  const detected = detectInitialLinks({text})
  const record =
    explicitRecord ??
    (detected.recordUri
      ? ({
          kind: 'link',
          uri: detected.recordUri,
        } satisfies RecordAttachmentInput)
      : undefined)
  const cardUri = explicitMedia ? undefined : detected.cardUri
  const cardIsAmbiguous =
    !!cardUri && classifyLinkTarget({uri: cardUri}) === 'pending-link'
  const media =
    explicitMedia ??
    (cardUri && !cardIsAmbiguous
      ? ({kind: 'link', uri: cardUri} satisfies MediaAttachmentInput)
      : undefined)
  /*
   * A short link waits as the pending link. With explicit media it can still
   * land as a record; a card result is then dropped, like any card that
   * arrives after media. With both slots already filled nothing could land.
   */
  const pendingLinkUri =
    record && media
      ? undefined
      : explicitMedia
        ? detected.pendingLinkUri
        : cardIsAmbiguous
          ? cardUri
          : undefined

  return {
    replyTo: opts.replyTo ? toReplyTarget({replyTo: opts.replyTo}) : undefined,
    threadgateAllowRules: postInteractionSettings?.threadgateAllowRules,
    postgateEmbeddingRules:
      postInteractionSettings?.postgateEmbeddingRules ?? [],
    posts: [
      {
        text,
        topic: opts.topic?.value,
        attachments: {
          record,
          media,
        },
        pendingLinkUri,
      },
    ],
  }
}

/**
 * An intent's `quoteUri` is an AT-URI, but the link resolver only understands
 * bsky.app URLs, so convert it the way the existing composer does. Anything
 * other than a post AT-URI with a record key drops the quote.
 */
function quoteUriToRecordInput({
  quoteUri,
}: {
  quoteUri: string | undefined
}): RecordAttachmentInput | undefined {
  const postUri = parsePostAtUri(quoteUri)
  const path = postUri ? postUriToRelativePath(postUri) : undefined
  return path ? {kind: 'link', uri: toBskyAppUrl(path)} : undefined
}

/**
 * Convert a loaded draft without mounting a store or dispatching edits.
 *
 * Structural problems (conflicting or unsupported content) reject here. Media
 * whose local file did not load (saved on another device, or deleted) is left
 * out, as in the existing composer, and a post left with nothing to label
 * loses its self-labels. Media metadata is not read: restored images and
 * videos pass through with their durable local ref, and the upload workers
 * prepare them, so a metadata failure surfaces as that item's upload failure
 * rather than blocking the whole draft, keeping its local ref. It returns a
 * promise, and rejects rather than throws, so callers can treat both adapters
 * alike.
 *
 * Post order, text, and self-labels are kept; the draft's top-level `langs`
 * apply to every post, and `isDirty` starts false. Saved gate fields are used
 * instead of account defaults, unknown typed rules included. Legacy
 * `embedImages` are read before `embedGallery` items under the shared
 * ten-image limit. Tenor and Klipy URLs become GIFs; other URLs become record
 * or card candidates by kind, and a short link becomes the pending link
 * unless both slots are already filled. Saved records are fetched again as
 * links, so they get the same checks as any other quote.
 */
export function draftToInitialState({
  onError,
  ...input
}: DraftToInitialStateInput): Promise<ThreadStoreInitialState> {
  return new Promise<ThreadStoreInitialState>(resolve =>
    resolve(normalizeDraft(input)),
  ).catch((cause: unknown) => {
    reportInitializationError({onError, cause})
    throw cause
  })
}

/** For owning callers that deliberately leave adapter-level reporting off. */
export function reportInitializationError({
  onError,
  cause,
}: {
  onError: ComposerOnError | undefined
  cause: unknown
}) {
  const adapterError = cause instanceof ComposerAdapterError ? cause : undefined
  const hasCause = adapterError && Object.hasOwn(adapterError, 'cause')
  const diagnostic = hasCause ? adapterError.cause : cause
  if (isComposerCancellation({cause: diagnostic})) return
  reportComposerError({
    onError,
    event: {
      source: 'initialization',
      code: adapterError?.code ?? 'initial-state-failed',
      kind: adapterError
        ? hasCause
          ? 'operational'
          : 'validation'
        : 'unexpected',
      recovery: adapterError ? 'edit' : 'none',
    },
    cause: diagnostic,
  })
}

function normalizeDraft({
  draftId,
  draft,
  loadedMedia,
}: Omit<DraftToInitialStateInput, 'onError'>): ThreadStoreInitialState {
  const posts = draft.posts.map(post =>
    draftPostToInitialState({
      post,
      langs: draft.langs ?? [],
      loadedMedia,
    }),
  )

  return {
    draftId,
    isDirty: false,
    threadgateAllowRules: draft.threadgateAllow,
    postgateEmbeddingRules: draft.postgateEmbeddingRules ?? [],
    posts,
  }
}

function draftPostToInitialState({
  post,
  langs,
  loadedMedia,
}: {
  post: app.bsky.draft.defs.DraftPost
  langs: readonly string[]
  loadedMedia: ReadonlyMap<string, string>
}) {
  /* Structural checks count every saved item, loaded or not. */
  const images = restoreImages({post, loadedMedia})
  const videos = post.embedVideos ?? []
  if (videos.length > 1) {
    throw new ComposerAdapterError(
      'conflicting-attachments',
      'Draft contains more than one video',
    )
  }
  if (images.length > MAX_IMAGES_PER_POST) {
    throw new ComposerAdapterError(
      'oversized-images',
      'Draft contains too many images',
    )
  }

  const recordRefs = post.embedRecords ?? []
  if (recordRefs.length > 1) {
    throw new ComposerAdapterError(
      'conflicting-attachments',
      'Draft contains more than one record attachment',
    )
  }
  const record = recordRefs[0]
    ? draftRecordToAttachment({record: recordRefs[0].record})
    : undefined

  const externals = post.embedExternals ?? []
  const externalInputs = externals.map(external =>
    draftExternalToInput({uri: external.uri}),
  )
  const gifs = externalInputs.filter(
    (input): input is Extract<MediaAttachmentInput, {kind: 'gif'}> =>
      input.kind === 'gif',
  )
  const linkInputs = externalInputs.filter(
    (input): input is Extract<MediaAttachmentInput, {kind: 'link'}> =>
      input.kind === 'link',
  )
  const externalRecordInputs = linkInputs.filter(
    input => classifyLinkTarget({uri: input.uri}) === 'record',
  )
  const externalMediaInputs = linkInputs.filter(
    input => classifyLinkTarget({uri: input.uri}) === 'media',
  )
  /*
   * A short link can turn out to be a record or a card, so it waits as the
   * pending link rather than in the media slot. It doesn't conflict with
   * images or video, but it still competes with another card URL.
   */
  const pendingLinkInputs = linkInputs.filter(
    input => classifyLinkTarget({uri: input.uri}) === 'pending-link',
  )

  if (
    gifs.length > 1 ||
    externalRecordInputs.length > 1 ||
    externalMediaInputs.length + pendingLinkInputs.length > 1
  ) {
    throw new ComposerAdapterError(
      'conflicting-attachments',
      'Draft contains competing external attachments',
    )
  }
  if (record && externalRecordInputs.length > 0) {
    throw new ComposerAdapterError(
      'conflicting-attachments',
      'Draft contains competing record attachments',
    )
  }
  if (gifs.length > 0 && linkInputs.length > 0) {
    throw new ComposerAdapterError(
      'conflicting-attachments',
      'Draft contains both a GIF and another external attachment',
    )
  }

  const externalRecord = externalRecordInputs[0]
  const normalizedRecord = record ?? externalRecord
  const video = videos[0]
    ? restoreVideo({video: videos[0], loadedMedia})
    : undefined
  if (images.length > 0 && videos.length > 0) {
    throw new ComposerAdapterError(
      'conflicting-attachments',
      'Draft contains both images and video',
    )
  }
  if (
    images.length > 0 &&
    (gifs.length > 0 || externalMediaInputs.length > 0)
  ) {
    throw new ComposerAdapterError(
      'conflicting-attachments',
      'Draft contains images and another media attachment',
    )
  }
  if (
    videos.length > 0 &&
    (gifs.length > 0 || externalMediaInputs.length > 0)
  ) {
    throw new ComposerAdapterError(
      'conflicting-attachments',
      'Draft contains video and another media attachment',
    )
  }

  /*
   * Media saved on another device, or deleted since, is left out, as in the
   * existing composer. Labels go with it once nothing is left to label, as
   * when the media slot is emptied by hand.
   */
  const loadedImages = images.filter(image => image !== undefined)
  let media: MediaAttachmentInput | undefined
  if (loadedImages.length > 0) {
    media = {kind: 'images', items: loadedImages}
  } else if (video) {
    media = {kind: 'video', item: video}
  } else {
    media = gifs[0] ?? externalMediaInputs[0]
  }
  const lostAllMedia = !media && (images.length > 0 || videos.length > 0)

  return {
    text: post.text,
    langs: [...langs],
    labels: lostAllMedia ? [] : draftLabels({post}),
    topic: post.topic?.value,
    attachments: {record: normalizedRecord, media},
    /* With both slots already filled nothing could land. */
    pendingLinkUri:
      normalizedRecord && media ? undefined : pendingLinkInputs[0]?.uri,
  }
}

function restoreImages({
  post,
  loadedMedia,
}: {
  post: app.bsky.draft.defs.DraftPost
  loadedMedia: ReadonlyMap<string, string>
}): (PostMediaImageInput | undefined)[] {
  const entries = [...(post.embedImages ?? [])]
  if (post.embedGallery) {
    for (const item of post.embedGallery.items) {
      if (!isDraftImageEntry(item)) {
        throw new ComposerAdapterError(
          'unsupported-gallery-entry',
          'Draft gallery contains an unsupported entry',
        )
      }
      entries.push(item)
    }
  }

  /*
   * The image worker reads dimensions; drafts do not store them. An image
   * whose file did not load is undefined.
   */
  return entries.map(image => {
    const uri = loadedMedia.get(image.localRef.path)
    return uri
      ? {uri, altText: image.alt, localRefPath: image.localRef.path}
      : undefined
  })
}

/**
 * The MIME type comes from the local ref (the only type a draft records); the
 * video worker resolves dimensions, duration, and size. An `image/gif` ref
 * keeps an animated GIF file on the GIF-safe preparation path. Undefined when
 * the file did not load.
 */
function restoreVideo({
  video,
  loadedMedia,
}: {
  video: app.bsky.draft.defs.DraftEmbedVideo
  loadedMedia: ReadonlyMap<string, string>
}): PostMediaVideoInput | undefined {
  const uri = loadedMedia.get(video.localRef.path)
  if (!uri) return undefined
  return {
    uri,
    mimeType: parseVideoMimeType({localRefPath: video.localRef.path}),
    altText: video.alt,
    localRefPath: video.localRef.path,
    captions: video.captions?.map(caption => ({
      lang: caption.lang,
      content: caption.content,
    })),
  }
}

/**
 * Suggest at most one record URL and one card URL from the initial text, like
 * the existing composer. A short link can be either kind until it resolves,
 * so it competes for the card suggestion and is also reported as
 * `pendingLinkUri` for intents whose explicit media leaves no room for a card.
 */
function detectInitialLinks({text}: {text: string}) {
  type Match = {facet: app.bsky.richtext.facet.Main; rt: RichText}
  const recordUris = new Map<string, Match>()
  const cardUris = new Map<string, Match>()
  const pendingLinkUris = new Map<string, Match>()
  if (!text) {
    return {
      recordUri: undefined,
      cardUri: undefined,
      pendingLinkUri: undefined,
    }
  }

  const richText = new RichText({text})
  richText.detectFacetsWithoutResolution()
  for (const facet of richText.facets ?? []) {
    for (const feature of facet.features) {
      if (!bsky.isType(app.bsky.richtext.facet.link, feature)) continue
      const uri = feature.uri
      const target = classifyLinkTarget({uri})
      const match = {facet, rt: richText}
      if (target === 'record') {
        recordUris.set(uri, match)
      } else {
        cardUris.set(uri, match)
        if (target === 'pending-link') pendingLinkUris.set(uri, match)
      }
    }
  }

  const past = new Set<string>()
  const cardUri = suggestLinkCardUri(true, cardUris, new Map(), past)
  const recordUri = suggestLinkCardUri(true, recordUris, new Map(), past)
  const pendingLinkUri = suggestLinkCardUri(
    true,
    pendingLinkUris,
    new Map(),
    new Set(),
  )
  return {recordUri, cardUri, pendingLinkUri}
}

function toReplyTarget({
  replyTo,
}: {
  replyTo: NonNullable<ComposerOpts['replyTo']>
}): ThreadReplyTarget {
  const {moderation: _moderation, ...reply} = replyTo
  return {
    uri: reply.uri,
    cid: reply.cid,
    text: reply.text,
    langs: [...(reply.langs ?? [])],
    author: cloneWithoutModeration({value: reply.author}),
    embed: reply.embed
      ? cloneWithoutModeration({value: reply.embed})
      : undefined,
  }
}

/**
 * A saved record is restored as its bsky.app URL, so the store fetches it
 * again like a pasted link: it gets a fresh preview and the same block and
 * embedding checks as any other quote, and a record that now fails them
 * becomes a failed record slot rather than disappearing.
 */
function draftRecordToAttachment({
  record,
}: {
  record: app.bsky.draft.defs.DraftEmbedRecord['record']
}): RecordAttachmentInput {
  const url = recordUriToBskyAppUrl({uri: record.uri})
  if (!url) {
    throw new ComposerAdapterError(
      'unsupported-record',
      'Draft contains an unsupported record attachment',
    )
  }
  return {kind: 'link', uri: url}
}

/** The bsky.app URL the link resolver reads for a record kind it supports. */
function recordUriToBskyAppUrl({uri}: {uri: string}): string | undefined {
  let parsed: AtUri
  try {
    parsed = new AtUri(uri)
  } catch {
    return undefined
  }
  const {hostname: did, collection, rkey} = parsed
  if (!rkey) return undefined
  if (collection === 'app.bsky.feed.post') {
    return toBskyAppUrl(`/profile/${did}/post/${rkey}`)
  }
  if (collection === 'app.bsky.feed.generator') {
    return toBskyAppUrl(`/profile/${did}/feed/${rkey}`)
  }
  if (collection === 'app.bsky.graph.list') {
    return toBskyAppUrl(`/profile/${did}/lists/${rkey}`)
  }
  if (collection === 'app.bsky.graph.starterpack') {
    return toBskyAppUrl(`/starter-pack/${did}/${rkey}`)
  }
  return undefined
}

function isDraftImageEntry(
  value: unknown,
): value is app.bsky.draft.defs.DraftEmbedImage {
  if (bsky.isType(app.bsky.draft.defs.draftEmbedImage, value)) return true
  if (!value || typeof value !== 'object') return false
  const image = value as {
    alt?: unknown
    localRef?: {path?: unknown}
  }
  return (
    (image.alt === undefined || typeof image.alt === 'string') &&
    typeof image.localRef?.path === 'string'
  )
}

function draftExternalToInput({uri}: {uri: string}): MediaAttachmentInput {
  const gif = parseDraftGif({uri})
  if (gif) return {kind: 'gif', item: {gif, altText: gif.content_description}}

  return {kind: 'link', uri}
}

function parseDraftGif({uri}: {uri: string}): Gif | undefined {
  let url: URL
  try {
    url = new URL(uri)
  } catch {
    return undefined
  }
  if (url.hostname !== TENOR_HOSTNAME && url.hostname !== KLIPY_HOSTNAME) {
    return undefined
  }

  const width = Number(url.searchParams.get('ww'))
  const height = Number(url.searchParams.get('hh'))
  if (!validDimensions({width, height})) return undefined
  const alt = url.searchParams.get('alt') ?? ''
  const mp4Slug = url.searchParams.get('mp4')
  const webmSlug = url.searchParams.get('webm')
  for (const key of ['ww', 'hh', 'alt', 'mp4', 'webm']) {
    url.searchParams.delete(key)
  }
  const baseUrl = url.toString()
  const format = {
    url: baseUrl,
    dims: [width, height] as [number, number],
    duration: 0,
    size: 0,
  }
  const mediaFormats: Gif['media_formats'] = {
    gif: format,
    tinygif: format,
    preview: format,
  }
  if (mp4Slug)
    mediaFormats.mp4 = {
      ...format,
      url: formatUrl({url, slug: mp4Slug, extension: 'mp4'}),
    }
  if (webmSlug)
    mediaFormats.webm = {
      ...format,
      url: formatUrl({url, slug: webmSlug, extension: 'webm'}),
    }

  return {
    id: '',
    created: 0,
    hasaudio: false,
    hascaption: false,
    flags: '',
    tags: [],
    title: alt,
    content_description: alt,
    itemurl: baseUrl,
    url: baseUrl,
    media_formats: mediaFormats,
  }
}

function formatUrl({
  url,
  slug,
  extension,
}: {
  url: URL
  slug: string
  extension: string
}) {
  const formatted = new URL(url.href)
  const parts = formatted.pathname.split('/')
  parts[parts.length - 1] = `${slug}.${extension}`
  formatted.pathname = parts.join('/')
  return formatted.toString()
}

function draftLabels({post}: {post: app.bsky.draft.defs.DraftPost}): string[] {
  if (!post.labels) return []
  const values = (post.labels as {values?: unknown}).values
  if (!Array.isArray(values)) {
    throw new ComposerAdapterError(
      'unsupported-labels',
      'Draft labels are not supported',
    )
  }
  return values.map(value => {
    if (
      !value ||
      typeof value !== 'object' ||
      typeof (value as {val?: unknown}).val !== 'string'
    ) {
      throw new ComposerAdapterError(
        'unsupported-labels',
        'Draft labels are not supported',
      )
    }
    return (value as {val: string}).val
  })
}

function parseVideoMimeType({localRefPath}: {localRefPath: string}): string {
  const parts = localRefPath.split(':')
  if (parts.length >= 3 && parts[1].includes('/')) return parts[1]
  return 'video/mp4'
}

function cloneWithoutModeration<T>({value}: {value: T}): T {
  if (Array.isArray(value)) {
    return value.map(item => cloneWithoutModeration({value: item})) as T
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, item]) =>
        key === 'moderation'
          ? []
          : [[key, cloneWithoutModeration({value: item})]],
      ),
    ) as T
  }
  return value
}
