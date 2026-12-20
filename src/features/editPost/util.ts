import {RichText} from '@bsky/sdk/richtext'

import {SELF_LABELS, type SelfLabel} from '#/lib/moderation'
import {richTextToString} from '#/lib/strings/rich-text-helpers'
import {app, com} from '#/lexicons'
import * as bsky from '#/types/bsky'

/**
 * How long after posting the edit window stays open in the UI. The AppView
 * accepts edits for 30 seconds longer, to allow for slow connections and
 * clocks that are slightly off.
 */
export const EDIT_WINDOW_MS = 5 * 60_000

export const MIN_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60_000

const DAY_MS = 24 * 60 * 60_000

/**
 * Milliseconds left to edit a post, measured from when the AppView first
 * indexed it, as the AppView does. Zero once the window has closed.
 */
export function getEditTimeRemaining(
  post: {indexedAt: string},
  now: number = Date.now(),
) {
  const postedAt = new Date(post.indexedAt).getTime()
  if (Number.isNaN(postedAt)) return 0
  return Math.max(0, postedAt + EDIT_WINDOW_MS - now)
}

/**
 * Formats a duration as `m:ss`, rounding up so the countdown only shows 0:00
 * once the time has actually run out.
 */
export function formatTimeRemaining(ms: number) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/**
 * Whether the account is old enough to edit posts. Accounts without a known
 * creation date are allowed.
 */
export function getAccountEditEligibility(
  accountCreatedAt: string | undefined,
  now: number = Date.now(),
): {eligible: true} | {eligible: false; daysLeft: number} {
  if (!accountCreatedAt) return {eligible: true}
  const createdAt = new Date(accountCreatedAt).getTime()
  if (Number.isNaN(createdAt)) return {eligible: true}
  const remaining = createdAt + MIN_ACCOUNT_AGE_MS - now
  if (remaining <= 0) return {eligible: true}
  return {eligible: false, daysLeft: Math.ceil(remaining / DAY_MS)}
}

/**
 * The text to prefill the edit composer with. Shortened links are expanded
 * back to their full URL, so the composer detects them again when the post is
 * saved.
 */
export function getEditableText(record: app.bsky.feed.post.Main) {
  const rt = new RichText({text: record.text, facets: record.facets})
  return richTextToString(rt, false)
}

export type EditableImage = {
  alt: string
  thumb: string
  width: number
  height: number
}

type RecordEmbed = app.bsky.feed.post.Main['embed']
type ViewEmbed = app.bsky.feed.defs.PostView['embed']
type WithAlt = {alt: string}

/**
 * Gallery items are an open union, so only items with alt text count.
 */
function hasAlt<T>(item: T): item is T & WithAlt {
  return typeof (item as {alt?: unknown}).alt === 'string'
}

function setAlts<T>(items: T[], alts: string[]): T[] {
  let i = 0
  return items.map(item => {
    if (!hasAlt(item)) return item
    const alt = alts[i++]
    return alt === undefined ? item : {...item, alt}
  })
}

function getRecordMedia(embed: RecordEmbed) {
  return bsky.isType(app.bsky.embed.recordWithMedia, embed)
    ? embed.media
    : embed
}

function getViewMedia(embed: ViewEmbed) {
  return bsky.isType(app.bsky.embed.recordWithMedia.view, embed)
    ? embed.media
    : embed
}

function getRecordImages(embed: RecordEmbed): WithAlt[] {
  const media = getRecordMedia(embed)
  if (bsky.isType(app.bsky.embed.images, media)) return media.images
  if (bsky.isType(app.bsky.embed.gallery, media)) {
    return media.items.filter(hasAlt)
  }
  return []
}

function getViewImages(
  embed: ViewEmbed,
): {thumb: string; aspectRatio?: {width: number; height: number}}[] {
  const media = getViewMedia(embed)
  if (bsky.isType(app.bsky.embed.images.view, media)) return media.images
  if (bsky.isType(app.bsky.embed.gallery.view, media)) {
    return media.items.flatMap(item =>
      bsky.isType(app.bsky.embed.gallery.viewImage, item)
        ? [{thumb: item.thumbnail, aspectRatio: item.aspectRatio}]
        : [],
    )
  }
  return []
}

export function getEditableImages(
  post: app.bsky.feed.defs.PostView,
  record: app.bsky.feed.post.Main,
): EditableImage[] {
  const viewImages = getViewImages(post.embed)
  return getRecordImages(record.embed).map((image, i) => {
    const view = viewImages[i]
    return {
      alt: image.alt,
      thumb: view?.thumb ?? '',
      width: view?.aspectRatio?.width ?? 1,
      height: view?.aspectRatio?.height ?? 1,
    }
  })
}

/**
 * Returns a copy of the record's embed with the given alt text, one per image.
 * Everything else in the embed is left exactly as it was, since the AppView
 * rejects edits that change anything but text, facets, langs, alt text and
 * added self-labels.
 */
export function withImageAltText(
  embed: RecordEmbed,
  alts: string[],
): RecordEmbed {
  const media = getRecordMedia(embed)
  let next: typeof media = media
  if (bsky.isType(app.bsky.embed.images, media)) {
    next = {...media, images: setAlts(media.images, alts)}
  } else if (bsky.isType(app.bsky.embed.gallery, media)) {
    next = {...media, items: setAlts(media.items, alts)}
  }
  if (next === media) return embed
  if (bsky.isType(app.bsky.embed.recordWithMedia, embed)) {
    return {...embed, media: next as typeof embed.media}
  }
  return next
}

export function withViewImageAltText(
  embed: ViewEmbed,
  alts: string[],
): ViewEmbed {
  const media = getViewMedia(embed)
  let next: typeof media = media
  if (bsky.isType(app.bsky.embed.images.view, media)) {
    next = {...media, images: setAlts(media.images, alts)}
  } else if (bsky.isType(app.bsky.embed.gallery.view, media)) {
    next = {...media, items: setAlts(media.items, alts)}
  }
  if (next === media) return embed
  if (bsky.isType(app.bsky.embed.recordWithMedia.view, embed)) {
    return {...embed, media: next as typeof embed.media}
  }
  return next
}

/**
 * Whether the edit composer offers content warnings: the same posts as the
 * regular composer (media or a link card), and only if any labels the post
 * has are self-labels we can add to.
 */
export function canAddSelfLabels(record: app.bsky.feed.post.Main) {
  if (
    record.labels &&
    !bsky.matches(com.atproto.label.defs.selfLabels, record.labels)
  ) {
    return false
  }
  const embed = record.embed
  const media = bsky.isType(app.bsky.embed.recordWithMedia, embed)
    ? embed.media
    : embed
  return (
    bsky.isType(app.bsky.embed.images, media) ||
    bsky.isType(app.bsky.embed.gallery, media) ||
    bsky.isType(app.bsky.embed.video, media) ||
    bsky.isType(app.bsky.embed.external, media)
  )
}

export function getSelfLabels(record: app.bsky.feed.post.Main): SelfLabel[] {
  if (!bsky.matches(com.atproto.label.defs.selfLabels, record.labels)) {
    return []
  }
  return record.labels.values
    .map(label => label.val)
    .filter((val): val is SelfLabel =>
      (SELF_LABELS as readonly string[]).includes(val),
    )
}

/**
 * The AppView rejects edits that remove a self-label, so labels are only ever
 * added to the ones the post already has, including any we don't know.
 */
export function withAddedSelfLabels(
  record: app.bsky.feed.post.Main,
  labels: SelfLabel[],
): app.bsky.feed.post.Main['labels'] {
  const existing = bsky.matches(
    com.atproto.label.defs.selfLabels,
    record.labels,
  )
    ? record.labels.values
    : []
  const vals = new Set(existing.map(label => label.val))
  const added = labels.filter(val => !vals.has(val))
  if (added.length === 0) return record.labels
  return {
    $type: 'com.atproto.label.defs#selfLabels',
    values: [...existing, ...added.map(val => ({val}))],
  }
}
