import {moderateProfile, type ModerationOpts} from '@bsky/sdk/moderation'

import {type ActivityGroupItem} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {
  type AtmosphereContent,
  getProfileBanner,
} from '#/components/atmosphere/content'
import {getPublicationAuthor} from '#/components/atmosphere/StandardSite/utils'

type Ranked<T> = {
  item: T
  /** Position in the original, newest-first order. */
  index: number
  blurred: boolean
  hasImage: boolean
  /** People the viewer follows who engaged with it. */
  knownCount: number
  /** Everyone who engaged with it. */
  totalCount: number
}

/**
 * Orders an actor group's items for display. Blurred items always sink. The
 * lead, shown as the full card, is the most popular item with an image, or the
 * most popular one without. The rest follow by popularity, with an image
 * breaking ties. Popularity counts people the viewer follows first, then
 * everyone. Remaining ties keep the newest first.
 */
export function sortGroupItems<
  T extends Pick<ActivityGroupItem, 'content' | 'moderation'>,
>(items: T[], moderationOpts: ModerationOpts): T[] {
  const ranked: Ranked<T>[] = items.map((item, index) => ({
    item,
    index,
    blurred: item.moderation.blur,
    hasImage: hasImage(item.content, moderationOpts),
    ...getPopularity(item.content),
  }))
  const [lead, ...rest] = [...ranked].sort(
    (x, y) =>
      compareBlur(x, y) ||
      compareImage(x, y) ||
      comparePopularity(x, y) ||
      x.index - y.index,
  )
  rest.sort(
    (x, y) =>
      compareBlur(x, y) ||
      comparePopularity(x, y) ||
      compareImage(x, y) ||
      x.index - y.index,
  )
  return lead ? [lead, ...rest].map(({item}) => item) : []
}

function compareBlur(x: Ranked<unknown>, y: Ranked<unknown>) {
  return Number(x.blurred) - Number(y.blurred)
}

function compareImage(x: Ranked<unknown>, y: Ranked<unknown>) {
  return Number(y.hasImage) - Number(x.hasImage)
}

function comparePopularity(x: Ranked<unknown>, y: Ranked<unknown>) {
  return y.knownCount - x.knownCount || y.totalCount - x.totalCount
}

/**
 * Whether the item's full card shows an image: an article's own (not its
 * author's banner), any gallery, or a publication author's banner that
 * moderation allows.
 */
function hasImage(
  content: AtmosphereContent,
  moderationOpts: ModerationOpts,
): boolean {
  switch (content.type) {
    case 'article':
      return !!content.view.image
    case 'gallery':
      return true
    case 'publication': {
      const author = getPublicationAuthor(content.view)
      return (
        !!author &&
        !!getProfileBanner(author) &&
        !moderateProfile(author, moderationOpts).ui('banner').blur
      )
    }
    case 'livestream':
      return false
  }
}

function getPopularity(content: AtmosphereContent) {
  switch (content.type) {
    case 'article':
    case 'gallery':
      return {
        knownCount: content.view.viewer?.knownLikerCount ?? 0,
        totalCount: content.view.likeCount ?? 0,
      }
    case 'publication':
      return {
        knownCount: content.view.viewer?.knownSubscriberCount ?? 0,
        totalCount: content.view.subscriptionCount ?? 0,
      }
    case 'livestream':
      return {knownCount: 0, totalCount: 0}
  }
}
