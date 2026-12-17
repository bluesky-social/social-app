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
import {PhotoCardListItem} from '#/components/atmosphere/PhotoCard/PhotoCardListItem'
import {DocumentListItem} from '#/components/atmosphere/StandardSite/DocumentListItem'
import {PublicationCardListItem} from '#/components/atmosphere/StandardSite/PublicationCardListItem'
import {ArrowRight_Stroke2_Corner0_Rounded as ArrowRightIcon} from '#/components/icons/Arrow'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type ActivityCardRow, type ActivityGroupItem} from '../rows'
import {ActivityContentHider} from './ActivityContentHider'

/** How many of a group's items list under its newest card. */
const MAX_LIST_ITEMS = 2
const LINE_WIDTH = 1
/** The line's inset from the card's edge. */
const LINE_X = 10
/** The space for the line and its branches, left of the list. */
const RAIL_WIDTH = 26
/**
 * How far each branch runs under its item's thumbnail, so it meets the image
 * with no gap whatever the image's corner radius.
 */
const BRANCH_OVERLAP = 4
/**
 * How far the line reaches up above the list, behind the card it hangs from,
 * so it starts under the card at any spacing.
 */
const LINE_REACH = 28
const CURVE_RADIUS = 8
/** The space between list items. */
const ITEM_GAP = 10
/** Extra space above the first list item, beyond the row's gap. */
const FIRST_ITEM_OFFSET = 2

/**
 * The rest of an actor group, below its newest card: up to two items, then a
 * link to any others. A line comes out from behind the card and runs down
 * the items, branching into each one's thumbnail. It ends at the last branch,
 * or curves into the link. The card must draw above the list (see
 * `ActivityCard`) for the line to start behind it.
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
  const t = useTheme()
  const lineColor = t.atoms.border_contrast_low.borderColor
  const [lead, ...rest] = groupItems
  const items = rest.slice(0, MAX_LIST_ITEMS)
  const shown = new Set([lead, ...items].map(item => item.uri))
  const remaining = row.subjectUris?.filter(uri => !shown.has(uri)) ?? []
  // A group is all one collection, so all one type.
  const type = row.content.type
  const hasMore = remaining.length > 0 && type !== 'livestream'

  return (
    <View testID="activityGroupList">
      <View>
        {items.map((item, index) => (
          <View
            key={item.uri}
            style={{
              marginTop: index === 0 ? FIRST_ITEM_OFFSET : ITEM_GAP,
              paddingLeft: RAIL_WIDTH,
            }}>
            <ItemLine
              lineColor={lineColor}
              top={index === 0 ? -(FIRST_ITEM_OFFSET + LINE_REACH) : -ITEM_GAP}
              isEnd={index === items.length - 1 && !hasMore}
            />
            <ActivityContentHider moderation={item.moderation}>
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
                <ActivityContentListItem content={item.content} />
              </AtmosphereContentItem>
            </ActivityContentHider>
          </View>
        ))}
      </View>
      {hasMore && (
        <View
          style={[
            a.flex_row,
            a.align_center,
            {marginTop: ITEM_GAP, paddingLeft: RAIL_WIDTH},
          ]}>
          {/*
           * Continues the line through the gap above and curves into the
           * link, with the curve's stroke centered on it.
           */}
          <View
            style={[
              a.absolute,
              {
                top: -ITEM_GAP,
                bottom: '50%',
                left: LINE_X,
                marginBottom: -LINE_WIDTH / 2,
              },
            ]}>
            <View
              style={[
                a.flex_1,
                {width: LINE_WIDTH, backgroundColor: lineColor},
              ]}
            />
            <View
              style={{
                width: RAIL_WIDTH - LINE_X - 4,
                height: CURVE_RADIUS,
                borderLeftWidth: LINE_WIDTH,
                borderBottomWidth: LINE_WIDTH,
                borderBottomLeftRadius: CURVE_RADIUS,
                borderColor: lineColor,
              }}
            />
          </View>
          <MoreLink row={row} type={type} remaining={remaining} />
        </View>
      )}
    </View>
  )
}

/**
 * The line beside one list item, coming down from the item above (or from
 * behind the card) with a branch into the item's thumbnail. Through the
 * last item it turns into the thumbnail in a rounded corner and stops.
 * Drawn before the item, so the thumbnail covers the branch's end.
 */
function ItemLine({
  lineColor,
  top,
  isEnd,
}: {
  lineColor: string
  top: number
  isEnd: boolean
}) {
  const branchWidth = RAIL_WIDTH - LINE_X + BRANCH_OVERLAP
  if (isEnd) {
    return (
      <View
        testID="activityGroupListBranch"
        style={[
          a.absolute,
          {top, bottom: '50%', left: LINE_X, marginBottom: -LINE_WIDTH / 2},
        ]}>
        <View
          style={[a.flex_1, {width: LINE_WIDTH, backgroundColor: lineColor}]}
        />
        <View
          style={{
            width: branchWidth,
            height: CURVE_RADIUS,
            borderLeftWidth: LINE_WIDTH,
            borderBottomWidth: LINE_WIDTH,
            borderBottomLeftRadius: CURVE_RADIUS,
            borderColor: lineColor,
          }}
        />
      </View>
    )
  }
  return (
    <>
      <View
        style={[
          a.absolute,
          {
            top,
            bottom: 0,
            left: LINE_X,
            width: LINE_WIDTH,
            backgroundColor: lineColor,
          },
        ]}
      />
      <View
        testID="activityGroupListBranch"
        style={[
          a.absolute,
          {
            top: '50%',
            left: LINE_X,
            width: branchWidth,
            height: LINE_WIDTH,
            marginTop: -LINE_WIDTH / 2,
            backgroundColor: lineColor,
          },
        ]}
      />
    </>
  )
}

/** A list item for each kind of content that has one. */
function ActivityContentListItem({content}: {content: AtmosphereContent}) {
  const logPress = useLogContentPress()
  const sendFeedback = useAtmosphereFeedback()
  const onPress = () => {
    logPress()
    sendFeedback?.('app.bsky.feed.defs#clickthroughItem')
  }
  switch (content.type) {
    case 'article':
      return <DocumentListItem view={content.view} onPressCallback={onPress} />
    case 'gallery':
      return <PhotoCardListItem view={content.view} onPressCallback={onPress} />
    case 'publication':
      return (
        <PublicationCardListItem
          view={content.view}
          onPressCallback={onPress}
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
