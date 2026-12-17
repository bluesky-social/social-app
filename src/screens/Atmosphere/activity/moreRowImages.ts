import {getGalleryImage} from '#/components/atmosphere/content'
import {getPublicationAuthor} from '#/components/atmosphere/StandardSite/utils'
import {type app} from '#/lexicons'
import {type ActivityGroupItem} from './rows'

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
