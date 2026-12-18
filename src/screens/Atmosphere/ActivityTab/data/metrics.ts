import {getActivityGroupLayout} from '#/screens/Atmosphere/ActivityTab/data/groupLayout'
import {type ActivityCardRow} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {getContentMetricContextProps} from '#/components/atmosphere/metrics/content'

/**
 * Metrics for one of an activity row's cards. In an actor group,
 * `activityGroupPosition` is 0 for the lead card and counts up through the
 * compact cards below it, and `activityGroupMoreCount` is the size of the
 * "more" row, if any.
 */
export function getActivityCardMetric(
  row: ActivityCardRow,
  content: AtmosphereContent,
  position: number,
  activityGroupPosition?: number,
) {
  return getContentMetricContextProps(content.type, content.view, {
    position,
    activityCollection: row.collection,
    activityGrouping: row.grouping,
    activityGroupPosition,
    activityGroupMoreCount: getActivityGroupLayout(row)?.more?.uris.length,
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
    ...(getActivityGroupLayout(row)?.compact ?? []).map((item, i) => ({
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
