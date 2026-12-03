import {View} from 'react-native'
import {Trans} from '@lingui/react/macro'

import {useAtmosphereFeedback} from '#/screens/Atmosphere/feedback'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useLogContentPress,
} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {
  Document,
  type DocumentRecommenders,
} from '#/components/atmosphere/StandardSite/Document'
import {PublicationCard} from '#/components/atmosphere/StandardSite/PublicationCard'
import {site} from '#/lexicons'
import {
  type ActivityCardRow,
  type ActivityRow as ActivityRowModel,
} from '../rows'
import {ActivityContentHider} from './ActivityContentHider'
import {ActivityGroupList} from './ActivityGroupList'
import {ActivityHeader} from './ActivityHeader'
import {LivestreamCard} from './LivestreamCard'

export function ActivityRow({
  row,
  position,
  divider = true,
}: {
  row: ActivityRowModel
  /** 0-based, in the list. The first row gets extra room above. */
  position: number
  /** Whether to draw a border below the row. */
  divider?: boolean
}) {
  const t = useTheme()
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

function ActivityCard({
  row,
  position,
}: {
  row: ActivityCardRow
  position: number
}) {
  return (
    <>
      <ActivityHeader row={row} />
      <ActivityContentHider moderation={row.moderation}>
        <AtmosphereContentItem
          item={getContentMetricContextProps(
            row.content.type,
            row.content.view,
            {
              position,
              activityReferrerCollection: row.collection,
              activityReferrerGrouping: row.grouping,
            },
          )}>
          <ActivityContentCard
            content={row.content}
            recommenders={row.related.find(
              related =>
                related.collection === site.standard.graph.recommend.$type,
            )}
          />
        </AtmosphereContentItem>
      </ActivityContentHider>
      {row.groupItems && (
        <ActivityGroupList
          row={row}
          groupItems={row.groupItems}
          position={position}
        />
      )}
    </>
  )
}

export function ActivityWarning() {
  return (
    <Admonition type="warning">
      <Trans>This activity can’t be shown right now.</Trans>
    </Admonition>
  )
}

export function ActivityContentCard({
  content,
  recommenders,
}: {
  content: AtmosphereContent
  /** Shown in an article's social proof. */
  recommenders?: DocumentRecommenders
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
        <Document
          /*
           * Articles from publications the viewer subscribes to get the large
           * card. Uses the server's state, so a new subscription doesn't
           * resize the card until the next load.
           */
          variant={
            content.view.publisher?.viewer?.subscription ? 'default' : 'compact'
          }
          view={content.view}
          recommenders={recommenders}
          onPressCallback={onPress}
          onShareCallback={onShare}
        />
      )
    case 'publication':
      return (
        <PublicationCard
          view={content.view}
          onPressCallback={onPress}
          onShareCallback={onShare}
        />
      )
    case 'gallery':
      return <PhotoCard view={content.view} />
    case 'livestream':
      return <LivestreamCard content={content} />
  }
}
