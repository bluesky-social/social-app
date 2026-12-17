import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {type ActivityCardRow, type ActivityGroupItem} from './rows'

/** How many of a group's galleries list under its lead card. */
const MAX_GALLERIES = 2

/**
 * The items an actor group shows as compact cards below its lead card, from
 * its `groupItems`. Articles need an image, since a text-only compact card is
 * mostly empty. Galleries show up to two. Publications show none.
 */
export function getCompactGroupItems(groupItems: ActivityGroupItem[]) {
  return groupItems.slice(1).filter((item, i) => {
    switch (item.content.type) {
      case 'article':
        return !!item.content.view.image
      case 'gallery':
        return i < MAX_GALLERIES
      case 'publication':
      case 'livestream':
        return false
    }
  })
}

/**
 * Metrics for one of an activity row's cards. In an actor group,
 * `activityGroupPosition` is 0 for the lead card and counts up through the
 * compact cards below it.
 */
export function getActivityCardMetric(
  row: ActivityCardRow,
  content: AtmosphereContent,
  position: number,
  activityGroupPosition?: number,
) {
  return getContentMetricContextProps(content.type, content.view, {
    position,
    activityReferrerCollection: row.collection,
    activityReferrerGrouping: row.grouping,
    activityGroupPosition,
  })
}

/**
 * Metrics for each card in an activity row that counts an impression: the
 * lead card, then any compact cards. Blurred cards never count.
 */
export function getActivityImpressions(row: ActivityCardRow, position: number) {
  const cards = [
    {
      content: row.content,
      moderation: row.moderation,
      activityGroupPosition: row.groupItems ? 0 : undefined,
    },
    ...getCompactGroupItems(row.groupItems ?? []).map((item, i) => ({
      ...item,
      activityGroupPosition: i + 1,
    })),
  ]
  return cards.flatMap(card => {
    if (card.moderation.blur) return []
    const metric = getActivityCardMetric(
      row,
      card.content,
      position,
      card.activityGroupPosition,
    )
    return metric ? [metric] : []
  })
}
