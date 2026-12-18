import {type AtUriString} from '@atproto/syntax'

import {
  type ActivityCardRow,
  type ActivityGroupItem,
} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {getGalleryImage} from '#/components/atmosphere/content'
import {getPublicationAuthor} from '#/components/atmosphere/StandardSite/utils'
import {type app} from '#/lexicons'

export type ActivityGroupLayout = {
  /** Compact cards, in order, below the lead card. */
  compact: ActivityGroupItem[]
  /** The "N more" row below the compact cards. */
  more?: {
    /** Every subject the row opens, hydrated or not. */
    uris: AtUriString[]
    /** The drawable items among `uris`, which it can show and name. */
    items: ActivityGroupItem[]
  }
}

/**
 * What an actor group shows below its lead card, or undefined for nothing.
 *
 * "Extra items" are the group's subjects besides the lead, from
 * `subjectUris`. "Drawable" ones were hydrated and not hidden by moderation,
 * i.e. the rest of `groupItems`. Blurred items are drawable, since compact
 * cards mask them. The appview hydrates only a few subjects, so this goes by
 * what survived hydration and moderation, never by an assumed count.
 *
 * - Articles and galleries: with 1 or 2 extra items, a compact card for each
 *   drawable one; undrawable ones are dropped, though the header still counts
 *   them. With 3 or more, a compact card for the top-ranked drawable one (if
 *   any), then the "more" row for every other extra item, drawable or not.
 * - Articles without their own image are skimmed off first, since a compact
 *   card without a picture looks empty. The rules above apply to the rest,
 *   then the skimmed articles join the "more" row, which can then hold just
 *   one item.
 * - Publications: with 1 extra item, a compact card if it's drawable. With 2
 *   or more, just the "more" row for all of them.
 *
 * So a group whose only drawable item is the lead still gets the "more" row
 * when it has enough extra items, as its way to see them. None of this caps
 * how many subjects are hydrated: there are at most 2 compact cards, and the
 * row stands for any number of items.
 */
export function getActivityGroupLayout(
  row: ActivityCardRow,
): ActivityGroupLayout | undefined {
  const items = row.groupItems ?? []
  const [lead, ...drawable] = items
  if (!lead) return undefined
  const extraUris = (row.subjectUris ?? items.map(item => item.uri)).filter(
    uri => uri !== lead.uri,
  )
  // A group is all one collection, so all one type.
  const layout = getLayout(row.content.type, extraUris, drawable)
  return layout?.compact.length || layout?.more ? layout : undefined
}

function getLayout(
  type: ActivityCardRow['content']['type'],
  extraUris: AtUriString[],
  drawable: ActivityGroupItem[],
): ActivityGroupLayout | undefined {
  switch (type) {
    case 'article': {
      const textOnly = new Set(
        drawable.filter(item => !hasImage(item)).map(item => item.uri),
      )
      if (!textOnly.size) return getCardLayout(extraUris, drawable)
      const {compact, more} = getCardLayout(
        extraUris.filter(uri => !textOnly.has(uri)),
        drawable.filter(item => !textOnly.has(item.uri)),
      )
      // Keep the group's own order, from the full lists.
      const inMore = new Set([...(more?.uris ?? []), ...textOnly])
      return {
        compact,
        more: {
          uris: extraUris.filter(uri => inMore.has(uri)),
          items: drawable.filter(item => inMore.has(item.uri)),
        },
      }
    }
    case 'gallery':
      return getCardLayout(extraUris, drawable)
    case 'publication':
      return extraUris.length < 2
        ? {compact: drawable}
        : {compact: [], more: {uris: extraUris, items: drawable}}
    // Livestreams only show in the live now row.
    case 'livestream':
      return undefined
  }
}

/**
 * The layout for articles and galleries: every drawable item for 1 or 2 extra
 * items, otherwise the top-ranked one then the "more" row.
 */
function getCardLayout(
  extraUris: AtUriString[],
  drawable: ActivityGroupItem[],
): ActivityGroupLayout {
  if (extraUris.length < 3) return {compact: drawable}
  const [first] = drawable
  return {
    compact: first ? [first] : [],
    more: {
      uris: extraUris.filter(uri => uri !== first?.uri),
      items: drawable.slice(1),
    },
  }
}

function hasImage({content}: ActivityGroupItem) {
  return content.type !== 'article' || !!content.view.image
}

/** How many images the "more" row stacks. */
const MAX_IMAGES = 3

type Publication = app.bsky.embed.external.ViewArticlePublication

/**
 * One image in the "more" row's stack: a plain image, or a publication's icon
 * (see `PublicationIcon`). `key` identifies the picture, to show each once.
 */
export type MoreRowImage = {key: string} & (
  {type: 'image'; uri: string} | {type: 'publication'; view: Publication}
)

/**
 * The images the "more" row stacks for its items, by type: an article's own
 * image, or else its publication's icon; a gallery's first photo; a
 * publication's icon. Blurred items are left out, since the row has no mask
 * to click through. Each picture shows once, so articles from one publication
 * share one icon.
 */
export function getMoreRowImages(items: ActivityGroupItem[]): MoreRowImage[] {
  const seen = new Set<string>()
  return items
    .flatMap(item => (item.moderation.blur ? [] : (getImage(item) ?? [])))
    .filter(image => {
      if (seen.has(image.key)) return false
      seen.add(image.key)
      return true
    })
    .slice(0, MAX_IMAGES)
}

function getImage({content}: ActivityGroupItem): MoreRowImage | undefined {
  switch (content.type) {
    case 'article':
      if (content.view.image) {
        return {key: content.view.image, type: 'image', uri: content.view.image}
      }
      return content.view.publisher && toPublication(content.view.publisher)
    case 'gallery': {
      const thumbnail = getGalleryImage(content.view)?.thumbnail
      return thumbnail
        ? {key: thumbnail, type: 'image', uri: thumbnail}
        : undefined
    }
    case 'publication':
      return toPublication(content.view)
    case 'livestream':
      return undefined
  }
}

function toPublication(view: Publication): MoreRowImage {
  // The picture `PublicationIcon` ends up showing.
  const key = view.logo ?? getPublicationAuthor(view)?.avatar ?? view.uri
  return {key, type: 'publication', view}
}
