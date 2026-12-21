import {
  type AddMediaInput,
  type MediaAttachment,
  type PostMediaGif,
  type PostMediaImage,
  type PostMediaItem,
  type PostMediaVideo,
  type ThreadPost,
} from '#/components/ComposerV2/store/types'

/** Authoring limit for images/gallery, separate from the legacy images lexicon cap. */
export const MAX_IMAGES_PER_POST = 10

/** Item-level actions ignore link cards and unresolved media candidates. */
export function getMediaItems({
  media,
}: {
  media: MediaAttachment | undefined
}): PostMediaItem[] {
  if (media?.state !== 'resolved') return []
  switch (media.kind) {
    case 'images':
      return media.items
    case 'video':
    case 'gif':
      return [media.item]
    default:
      return []
  }
}

/** The post's selected media item with this ID, if the post still has it. */
export function findMediaItem({
  post,
  mediaId,
}: {
  post: ThreadPost | undefined
  mediaId: string
}): PostMediaItem | undefined {
  return getMediaItems({media: post?.attachments.media}).find(
    item => item.id === mediaId,
  )
}

/**
 * Only same-kind images may be appended to an occupied media slot. On an
 * empty slot the first input chooses the kind; other kinds are discarded.
 * Pending/failed link cards reserve the slot just like resolved cards do.
 */
export function filterMediaInputs({
  existing,
  inputs,
}: {
  existing: MediaAttachment | undefined
  inputs: AddMediaInput[]
}): AddMediaInput[] {
  if (inputs.length === 0) return []
  if (existing) {
    if (existing.state !== 'resolved' || existing.kind !== 'images') return []
    const remaining = MAX_IMAGES_PER_POST - existing.items.length
    if (remaining <= 0) return []
    return inputs.filter(i => i.kind === 'image').slice(0, remaining)
  }
  const kind = inputs[0].kind
  const sameKind = inputs.filter(i => i.kind === kind)
  const cap = kind === 'image' ? MAX_IMAGES_PER_POST : 1
  return sameKind.slice(0, cap)
}

/** Only an empty media slot or an existing image set accepts more items. */
export function computePostMediaSelectionsRemaining({
  media,
}: {
  media: MediaAttachment | undefined
}): {
  imageSelectionsRemaining: number
  videoSelectionsRemaining: number
  gifSelectionsRemaining: number
} {
  if (!media) {
    return {
      imageSelectionsRemaining: MAX_IMAGES_PER_POST,
      videoSelectionsRemaining: 1,
      gifSelectionsRemaining: 1,
    }
  }
  return {
    imageSelectionsRemaining:
      media.state === 'resolved' && media.kind === 'images'
        ? Math.max(0, MAX_IMAGES_PER_POST - media.items.length)
        : 0,
    videoSelectionsRemaining: 0,
    gifSelectionsRemaining: 0,
  }
}

export function buildPostMediaItem(args: {
  input: Extract<AddMediaInput, {kind: 'image'}>
  id: string
  postId: string
}): PostMediaImage
export function buildPostMediaItem(args: {
  input: Extract<AddMediaInput, {kind: 'video'}>
  id: string
  postId: string
}): PostMediaVideo
export function buildPostMediaItem(args: {
  input: Extract<AddMediaInput, {kind: 'gif'}>
  id: string
  postId: string
}): PostMediaGif
export function buildPostMediaItem(args: {
  input: AddMediaInput
  id: string
  postId: string
}): PostMediaItem
/** Copy source data into a fresh item with a new upload lifecycle. */
export function buildPostMediaItem({
  input,
  id,
  postId,
}: {
  input: AddMediaInput
  id: string
  postId: string
}): PostMediaItem {
  if (input.kind === 'image') {
    return {
      kind: 'image',
      id,
      postId,
      uri: input.uri,
      width: input.width,
      height: input.height,
      altText: input.altText ?? '',
      mimeType: input.mimeType,
      fileSize: input.fileSize,
      localRefPath: input.localRefPath,
      upload: {state: 'pending'},
    }
  }
  if (input.kind === 'video') {
    return {
      kind: 'video',
      id,
      postId,
      uri: input.uri,
      width: input.width,
      height: input.height,
      mimeType: input.mimeType,
      altText: input.altText ?? '',
      duration: input.duration,
      fileSize: input.fileSize,
      localRefPath: input.localRefPath,
      file: input.file,
      captions: normalizeCaptions({captions: input.captions}),
      captionUploads: [],
      upload: {state: 'pending'},
    }
  }
  return {
    kind: 'gif',
    id,
    postId,
    gif: input.gif,
    altText: input.altText ?? '',
  }
}

/*
 * Inbound captions can't reject a whole draft, so drop the ones that could
 * never publish correctly: blank languages, and later duplicates of a language.
 */
function normalizeCaptions({
  captions = [],
}: {
  captions?: ReadonlyArray<{lang: string; content: string}>
}) {
  const seen = new Set<string>()
  const result: Array<{lang: string; content: string}> = []
  for (const caption of captions) {
    const lang = caption.lang.trim()
    if (!lang || seen.has(lang)) continue
    seen.add(lang)
    result.push({lang, content: caption.content})
  }
  return result
}

/** Finite, positive width and height. Unknown or invalid sizes are false. */
export function validDimensions(value: {
  width?: number | null
  height?: number | null
}): value is {width: number; height: number} {
  const {width, height} = value
  return (
    typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0
  )
}
