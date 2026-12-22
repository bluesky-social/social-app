import {type UriString} from '@atproto/lex'
import {RichText} from '@bsky/sdk/richtext'

import {MAX_DRAFT_GRAPHEME_LENGTH} from '#/lib/constants'
import {mimeToExt} from '#/lib/media/video/util'
import {
  type DraftSaveError,
  type DraftSaveErrorCode,
} from '#/features/composer/drafts/types'
import {
  type PostMediaGif,
  type PostMediaImage,
  type PostMediaVideo,
  type ThreadPost,
  type ThreadState,
} from '#/features/composer/store/types'
import {knownVideoMimeType} from '#/features/composer/store/uploads/prepareMediaSource'
import {type app} from '#/lexicons'

/** The draft schema's post limit. */
const MAX_DRAFT_POSTS = 100
/** The draft schema's thread-wide language limit. */
const MAX_DRAFT_LANGS = 3

/** A new copy a save must store before the draft can reference it. */
export type DraftMediaCopy = {localRefPath: string; sourceUri: string}

/** Which local ref now holds a media item's bytes, for the store to reuse. */
export type SavedDraftMedia = {
  mediaId: string
  uri: string
  localRefPath: string
}

/** A compressed output file to store instead of a video's source. */
export type DraftVideoFile = {uri: string; mimeType: string}

export type SerializedDraft = {
  draft: app.bsky.draft.defs.Draft
  /** Copies to store first; their paths are new, so nothing is overwritten. */
  copies: DraftMediaCopy[]
  /** Every local ref the draft uses, reused or new. */
  refs: string[]
  savedMedia: SavedDraftMedia[]
}

/**
 * Converts a composition into draft data plus the media it needs stored. Pure:
 * the caller supplies everything it would otherwise read, and stores nothing
 * until this succeeds.
 *
 * What a draft can't hold:
 * - A reply target, so replies fail with `reply-not-supported`.
 * - Per-post languages: the first post with any supplies the thread-wide
 *   list, falling back to `defaultLanguages`.
 * - Explicit post tags, which are dropped.
 * - Link previews: cards, GIFs, and unresolved links are saved as URLs and
 *   resolved again on restore. A resolved quote is saved as a strong ref.
 * - More than one URL per post. The card or GIF keeps it, and an unresolved
 *   quote or pending short link alongside one is dropped. That combination
 *   is rare, and the existing composer drops unresolved quotes too.
 *
 * Media with a stored copy (`storedRefs`) reuses it. Anything else gets a new
 * path in the existing composer's formats (`image:{id}`,
 * `video:{mime}:{id}.{ext}`), so either composer can open the draft. A video
 * stores its compressed output file when `videoFiles` has one, else its
 * source.
 */
export function serializeDraft({
  state,
  defaultLanguages,
  deviceId,
  deviceName,
  storedRefs,
  videoFiles,
  createId,
}: {
  state: ThreadState
  defaultLanguages: readonly string[]
  deviceId: string | undefined
  deviceName: string
  storedRefs: ReadonlySet<string>
  videoFiles: ReadonlyMap<string, DraftVideoFile>
  createId: () => string
}): {ok: true; value: SerializedDraft} | {ok: false; error: DraftSaveError} {
  const fail = (
    code: DraftSaveErrorCode,
    post?: {postId: string; postIndex: number},
  ) => ({ok: false as const, error: {code, ...post}})

  if (state.replyTo) return fail('reply-not-supported')
  const posts = Object.entries(state.posts)
  if (posts.length > MAX_DRAFT_POSTS) return fail('too-many-posts')

  const value: SerializedDraft = {
    draft: {$type: 'app.bsky.draft.defs#draft', posts: []},
    copies: [],
    refs: [],
    savedMedia: [],
  }
  /** Stores the item's bytes, or reuses its stored copy, and returns the ref. */
  const storeMedia = ({
    item,
    sourceUri,
    newPath,
  }: {
    item: PostMediaImage | PostMediaVideo
    sourceUri: string
    newPath: () => string
  }) => {
    let localRefPath = item.localRefPath
    if (!localRefPath || !storedRefs.has(localRefPath)) {
      localRefPath = newPath()
      value.copies.push({localRefPath, sourceUri})
    }
    value.refs.push(localRefPath)
    value.savedMedia.push({mediaId: item.id, uri: item.uri, localRefPath})
    return {
      $type: 'app.bsky.draft.defs#draftEmbedLocalRef' as const,
      path: localRefPath,
    }
  }

  for (const [postIndex, [postId, post]] of posts.entries()) {
    if (
      new RichText({text: post.text}).graphemeLength > MAX_DRAFT_GRAPHEME_LENGTH
    ) {
      return fail('text-too-long', {postId, postIndex})
    }
    const draftPost: app.bsky.draft.defs.DraftPost = {
      $type: 'app.bsky.draft.defs#draftPost',
      text: post.text,
    }
    if (post.topic) draftPost.topic = {value: post.topic}
    if (post.labels.length > 0) {
      draftPost.labels = {
        $type: 'com.atproto.label.defs#selfLabels',
        values: post.labels.map(val => ({val})),
      }
    }

    /* A draft post holds one URL: a card, GIF, unresolved quote, or link. */
    let externalUri: string | undefined
    const {media, record} = post.attachments
    if (media?.state === 'pending' || media?.state === 'failed') {
      externalUri = media.uri
    } else if (media?.kind === 'images') {
      draftPost.embedGallery = {
        $type: 'app.bsky.draft.defs#draftEmbedGallery',
        items: media.items.map(item => ({
          $type: 'app.bsky.draft.defs#draftEmbedImage' as const,
          localRef: storeMedia({
            item,
            sourceUri: item.uri,
            newPath: () => `image:${createId()}`,
          }),
          alt: item.altText || undefined,
        })),
      }
    } else if (media?.kind === 'video') {
      draftPost.embedVideos = [
        serializeVideo({
          item: media.item,
          file: videoFiles.get(media.item.id),
          storeMedia,
          createId,
        }),
      ]
    } else if (media?.kind === 'gif') {
      externalUri = gifUrl({item: media.item})
    } else if (media) {
      externalUri = media.uri
    }

    if (record?.state === 'resolved') {
      draftPost.embedRecords = [
        {
          $type: 'app.bsky.draft.defs#draftEmbedRecord',
          record: {uri: record.record.uri, cid: record.record.cid},
        },
      ]
    } else if (record) {
      externalUri ??= record.uri
    }
    externalUri ??= post.pendingLinkUri
    if (externalUri) {
      draftPost.embedExternals = [
        {
          $type: 'app.bsky.draft.defs#draftEmbedExternal',
          uri: externalUri as UriString,
        },
      ]
    }
    value.draft.posts.push(draftPost)
  }

  const langs = draftLanguages({
    posts: posts.map(([, post]) => post),
    defaultLanguages,
  })
  if (langs.length > 0) value.draft.langs = langs
  if (state.threadgateAllowRules) {
    value.draft.threadgateAllow = state.threadgateAllowRules
  }
  if (state.postgateEmbeddingRules.length > 0) {
    value.draft.postgateEmbeddingRules = state.postgateEmbeddingRules
  }
  if (deviceId) value.draft.deviceId = deviceId
  value.draft.deviceName = deviceName.slice(0, 100)
  return {ok: true, value}
}

function serializeVideo({
  item,
  file,
  storeMedia,
  createId,
}: {
  item: PostMediaVideo
  file: DraftVideoFile | undefined
  storeMedia: (args: {
    item: PostMediaVideo
    sourceUri: string
    newPath: () => string
  }) => app.bsky.draft.defs.DraftEmbedLocalRef
  createId: () => string
}): app.bsky.draft.defs.DraftEmbedVideo {
  const sourceUri = file?.uri ?? item.uri
  /*
   * Restore routes by the MIME type in the path, so infer it from the source
   * when preparation hasn't recorded one yet: an animated GIF saved as MP4
   * would restore into the video probe instead of the GIF-safe path.
   */
  const mimeType =
    file?.mimeType ?? knownVideoMimeType({media: item}) ?? 'video/mp4'
  return {
    $type: 'app.bsky.draft.defs#draftEmbedVideo',
    localRef: storeMedia({
      item,
      sourceUri,
      /* The existing composer reads the MIME type back out of this path. */
      newPath: () => `video:${mimeType}:${createId()}.${extension(mimeType)}`,
    }),
    alt: item.altText || undefined,
    captions:
      item.captions.length > 0
        ? item.captions.map(caption => ({
            $type: 'app.bsky.draft.defs#draftEmbedCaption' as const,
            lang: caption.lang,
            content: caption.content,
          }))
        : undefined,
  }
}

/** Restore reads the MIME type from the path, so the extension is cosmetic. */
function extension(mimeType: string) {
  try {
    return mimeToExt(mimeType)
  } catch {
    return 'bin'
  }
}

/**
 * The existing composer's GIF format: the GIF's URL with its dimensions and
 * alt text as query parameters.
 */
function gifUrl({item}: {item: PostMediaGif}): string | undefined {
  const format = item.gif.media_formats.gif ?? item.gif.media_formats.tinygif
  if (!format?.url) return undefined
  const url = new URL(format.url)
  if (format.dims) {
    url.searchParams.set('ww', String(format.dims[0]))
    url.searchParams.set('hh', String(format.dims[1]))
  }
  if (item.altText) url.searchParams.set('alt', item.altText)
  return url.toString()
}

/**
 * Drafts hold one language list for the whole thread: the first post's that
 * has any, else the defaults.
 */
function draftLanguages({
  posts,
  defaultLanguages,
}: {
  posts: ThreadPost[]
  defaultLanguages: readonly string[]
}): string[] {
  const first = posts.find(post => post.langs.length > 0)?.langs
  return [...(first ?? defaultLanguages)].slice(0, MAX_DRAFT_LANGS)
}
