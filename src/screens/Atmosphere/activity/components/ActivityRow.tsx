import {View} from 'react-native'
import {type ImageProps} from 'expo-image'
import {Trans} from '@lingui/react/macro'

import {useAtmosphereFeedback} from '#/screens/Atmosphere/feedback'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useLogContentPress,
} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {
  type AtmosphereContent,
  getAssociatedProfile,
} from '#/components/atmosphere/content'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {DocumentMenu} from '#/components/atmosphere/StandardSite/Document'
import {DocumentCover} from '#/components/atmosphere/StandardSite/DocumentCover'
import {PublicationCover} from '#/components/atmosphere/StandardSite/PublicationCover'
import {type app, site, social} from '#/lexicons'
import {
  type ActivityCardRow,
  type ActivityRow as ActivityRowModel,
} from '../rows'
import {ActivityContentHider} from './ActivityContentHider'
import {ActivityGroupList} from './ActivityGroupList'
import {ActivityHeader} from './ActivityHeader'
import {LivestreamCard} from './LivestreamCard'

/** How many rows from the top of a feed load their images first. */
const PRIORITY_ROWS = 3

/**
 * The first rows' images load ahead of those further down, so the first screen
 * fills in first instead of sharing the network with cards below it.
 */
export function getImagePriority(position: number): ImageProps['priority'] {
  return position < PRIORITY_ROWS ? 'high' : 'normal'
}

export function ActivityRow({
  row,
  position,
  divider = true,
  edgeToEdge = false,
}: {
  row: ActivityRowModel
  /** 0-based, in the list. The first row gets extra room above. */
  position: number
  /** Whether to draw a border below the row. */
  divider?: boolean
  /** Cards run full width under their header, with a line between rows. */
  edgeToEdge?: boolean
}) {
  const t = useTheme()
  if (edgeToEdge && row.kind === 'card') {
    return (
      <View
        testID="activityRow"
        style={[a.border_b, t.atoms.border_contrast_low]}>
        <ActivityCard row={row} position={position} edgeToEdge />
      </View>
    )
  }
  return (
    <View
      testID={row.kind === 'card' ? 'activityRow' : 'activityWarningRow'}
      style={[
        a.gap_md,
        a.px_lg,
        // Rows' padding together makes the gap between them.
        a.py_md,
        position === 0 && a.pt_2xl,
        // A little more room after a group's list, which has no bottom edge.
        row.kind === 'card' &&
          row.groupItems && {paddingBottom: a.pb_md.paddingBottom + 8},
        divider && [a.border_b, t.atoms.border_contrast_low],
      ]}>
      {row.kind === 'card' ? (
        <ActivityCard row={row} position={position} />
      ) : (
        <ActivityWarning />
      )}
    </View>
  )
}

/** Room around a header above a full-width card, the same above and below. */
export const EDGE_HEADER_STYLE = [a.px_md, a.py_md]

/*
 * The header names who did what, so the card under it drops its byline, and
 * the card's menu moves up into the header.
 */
function ActivityCard({
  row,
  position,
  edgeToEdge = false,
}: {
  row: ActivityCardRow
  position: number
  edgeToEdge?: boolean
}) {
  return (
    <AtmosphereContentItem
      item={getContentMetricContextProps(row.content.type, row.content.view, {
        position,
        activityReferrerCollection: row.collection,
        activityReferrerGrouping: row.grouping,
      })}>
      <View style={edgeToEdge && EDGE_HEADER_STYLE}>
        <ActivityHeader
          row={row}
          menu={<ActivityContentMenu content={row.content} />}
        />
      </View>
      {/* Above the list below, whose line starts behind the card. */}
      <View style={row.groupItems && {zIndex: 1}}>
        <ActivityContentHider moderation={row.moderation}>
          <ActivityContentCard
            content={row.content}
            imagePriority={getImagePriority(position)}
            edgeToEdge={edgeToEdge}
            /*
             * The header names the author only when they did the activity.
             * Someone else's recommend keeps the card's byline.
             */
            underHeader={
              row.actor.did ===
              getAssociatedProfile(row.content.view.associatedProfiles)?.did
                ? 'activity'
                : 'recommendation'
            }
            showLatestArticles={!row.groupItems}
            recommenders={
              row.related.find(
                related =>
                  related.collection === site.standard.graph.recommend.$type,
              )?.actors
            }
          />
        </ActivityContentHider>
      </View>
      {row.groupItems && (
        <View
          style={
            edgeToEdge
              ? [a.pl_sm, a.pr_lg, a.pt_md, a.pb_lg]
              : // Clear of the card's rounded corner, which the line drops from.
                a.pl_sm
          }>
          <ActivityGroupList
            row={row}
            groupItems={row.groupItems}
            position={position}
          />
        </View>
      )}
    </AtmosphereContentItem>
  )
}

export function ActivityWarning() {
  return (
    <Admonition type="warning">
      <Trans>This activity can’t be shown right now.</Trans>
    </Admonition>
  )
}

/**
 * The menu of a card whose menu moves into the header above it, or null for
 * cards that keep their own.
 */
export function ActivityContentMenu({content}: {content: AtmosphereContent}) {
  switch (content.type) {
    case 'article':
      return (
        <DocumentMenu
          view={content.view}
          author={getAssociatedProfile(content.view.associatedProfiles)}
        />
      )
    case 'gallery':
      return (
        <AtmosphereCardMenu
          inline
          type="photo"
          item={content.view}
          reportableTypes={[social.grain.gallery.$type]}
          author={getAssociatedProfile(content.view.associatedProfiles)}
        />
      )
    default:
      return null
  }
}

export function ActivityContentCard({
  content,
  imagePriority = 'normal',
  edgeToEdge = false,
  underHeader,
  showLatestArticles = true,
  recommenders,
}: {
  content: AtmosphereContent
  imagePriority?: ImageProps['priority']
  /** Full width with square corners, for an edge-to-edge feed. */
  edgeToEdge?: boolean
  /**
   * The header above the card. Under `activity`, a header that names the
   * author, articles and galleries drop their byline. Under `recommendation`,
   * any other header, they keep it. Under either, their menu is in the
   * header (see `ActivityContentMenu`).
   */
  underHeader?: 'activity' | 'recommendation'
  /**
   * Whether a publication card lists its newest articles. Off when other
   * items are stacked under the card, which would make two lists in a row.
   */
  showLatestArticles?: boolean
  /**
   * People in this stretch of the feed who recommended the article, already
   * moderated, shown first among its recommenders' faces.
   */
  recommenders?: app.bsky.actor.defs.ProfileViewBasic[]
}) {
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
        <DocumentCover
          view={content.view}
          onPressCallback={onPress}
          onShareCallback={onShare}
          imagePriority={imagePriority}
          edgeToEdge={edgeToEdge}
          hideByline={underHeader === 'activity'}
          hideMenu={!!underHeader}
          recommenders={recommenders}
        />
      )
    case 'publication':
      return (
        <PublicationCover
          view={content.view}
          onPressCallback={onPress}
          onShareCallback={onShare}
          edgeToEdge={edgeToEdge}
          showLatestArticles={showLatestArticles}
        />
      )
    case 'gallery':
      return (
        <PhotoCard
          view={content.view}
          imagePriority={imagePriority}
          edgeToEdge={edgeToEdge}
          hideAuthor={underHeader === 'activity'}
          hideMenu={!!underHeader}
        />
      )
    case 'livestream':
      return <LivestreamCard content={content} />
  }
}
