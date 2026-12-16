import {View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {makeActivityListLink} from '#/screens/Atmosphere/activity/links'
import {useAtmosphereFeedback} from '#/screens/Atmosphere/feedback'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useAtmosphereMetricContext,
  useLogContentPress,
} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {Document} from '#/components/atmosphere/StandardSite/Document'
import {PublicationCard} from '#/components/atmosphere/StandardSite/PublicationCard'
import {ArrowRight_Stroke2_Corner0_Rounded as ArrowRightIcon} from '#/components/icons/Arrow'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type ActivityCardRow, type ActivityGroupItem} from '../rows'
import {ActivityContentHider} from './ActivityContentHider'

/** How many of a group's items list under its newest card. */
const MAX_LIST_ITEMS = 2

/**
 * The rest of an actor group, below its newest card: up to two items as
 * compact cards, then a link to any others.
 */
export function ActivityGroupList({
  row,
  groupItems,
  position,
}: {
  row: ActivityCardRow
  /** The row's `groupItems`, starting with the newest. */
  groupItems: ActivityGroupItem[]
  position: number
}) {
  const [lead, ...rest] = groupItems
  const items = rest.slice(0, MAX_LIST_ITEMS)
  const shown = new Set([lead, ...items].map(item => item.uri))
  const remaining = row.subjectUris?.filter(uri => !shown.has(uri)) ?? []
  // A group is all one collection, so all one type.
  const type = row.content.type
  const hasMore = remaining.length > 0 && type !== 'livestream'

  return (
    <View
      testID="activityGroupList"
      style={[
        a.gap_sm,
        // Stacks the cards as closely under the newest card as each other.
        {marginTop: a.gap_sm.gap - a.gap_md.gap},
      ]}>
      {items.map(item => (
        <ActivityContentHider key={item.uri} moderation={item.moderation}>
          <AtmosphereContentItem
            item={getContentMetricContextProps(
              item.content.type,
              item.content.view,
              {
                position,
                activityReferrerCollection: row.collection,
                activityReferrerGrouping: row.grouping,
              },
            )}>
            <ActivityContentCompactCard content={item.content} />
          </AtmosphereContentItem>
        </ActivityContentHider>
      ))}
      {hasMore && (
        <View style={[a.pt_xs]}>
          <MoreLink row={row} type={type} remaining={remaining} />
        </View>
      )}
    </View>
  )
}

/** A compact card for each kind of content that has one. */
function ActivityContentCompactCard({content}: {content: AtmosphereContent}) {
  const logPress = useLogContentPress()
  const sendFeedback = useAtmosphereFeedback()
  const onPress = () => {
    logPress()
    sendFeedback?.('app.bsky.feed.defs#clickthroughItem')
  }
  const onShare = () => sendFeedback?.('app.bsky.feed.defs#interactionShare')
  switch (content.type) {
    case 'article':
      return (
        <Document
          variant="compact"
          view={content.view}
          onPressCallback={onPress}
          onShareCallback={onShare}
        />
      )
    // Logs its own presses.
    case 'gallery':
      return <PhotoCard variant="compact" view={content.view} />
    case 'publication':
      return (
        <PublicationCard
          variant="compact"
          view={content.view}
          onPressCallback={onPress}
          onShareCallback={onShare}
        />
      )
    // Livestream groups don't get a list; see `groupItems`.
    case 'livestream':
      return null
  }
}

/** "+2 more articles", opening the group's items that aren't shown. */
function MoreLink({
  row,
  type,
  remaining,
}: {
  row: ActivityCardRow
  type: Exclude<AtmosphereContent['type'], 'livestream'>
  remaining: string[]
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const count = remaining.length
  const label = {
    article: l({
      message: plural(count, {
        one: '+# more article',
        other: '+# more articles',
      }),
      comment: 'Below a list of someone’s articles, opens the rest of them.',
    }),
    gallery: l({
      message: plural(count, {
        one: '+# more gallery',
        other: '+# more galleries',
      }),
      comment:
        'Below a list of someone’s photo galleries, opens the rest of them.',
    }),
    publication: l({
      message: plural(count, {
        one: '+# more publication',
        other: '+# more publications',
      }),
      comment:
        'Below a list of publications someone subscribed to, opens the rest of them.',
    }),
  }[type]

  return (
    <Link
      testID="activityGroupListMore"
      to={makeActivityListLink(remaining)}
      label={label}
      onPress={() => {
        if (!metricContext) return
        ax.metric('atmosphere:activity:viewAll', {
          ...metricContext,
          subjectCount: count,
          collection: row.collection,
        })
      }}
      style={[a.self_start, a.flex_row, a.align_center, a.gap_xs]}>
      {({hovered}) => (
        <>
          <Text
            style={[
              a.text_sm,
              a.font_semi_bold,
              {color: t.palette.primary_500},
              hovered && a.underline,
            ]}>
            {label}
          </Text>
          <ArrowRightIcon size="sm" fill={t.palette.primary_500} />
        </>
      )}
    </Link>
  )
}
