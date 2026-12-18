import {View} from 'react-native'
import {Trans} from '@lingui/react/macro'

import {ActivityContentHider} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentHider'
import {ActivityGroupList} from '#/screens/Atmosphere/ActivityTab/components/ActivityGroupList'
import {ActivityHeader} from '#/screens/Atmosphere/ActivityTab/components/ActivityHeader'
import {HEADER_GAP} from '#/screens/Atmosphere/ActivityTab/const'
import {
  type ActivityGroupLayout,
  getActivityGroupLayout,
} from '#/screens/Atmosphere/ActivityTab/data/groupLayout'
import {getActivityCardMetric} from '#/screens/Atmosphere/ActivityTab/data/metrics'
import {
  type ActivityCardRow,
  type ActivityRow as ActivityRowModel,
} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {useAtmosphereFeedback} from '#/components/atmosphere/feedFeedback'
import {
  AtmosphereContentItem,
  useLogContentPress,
} from '#/components/atmosphere/metrics/context'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {
  Document,
  type DocumentRecommenders,
} from '#/components/atmosphere/standardSite/Document'
import {PublicationCard} from '#/components/atmosphere/standardSite/PublicationCard'
import {site} from '#/lexicons'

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
  const layout = row.kind === 'card' ? getActivityGroupLayout(row) : undefined
  return (
    <View
      testID={row.kind === 'card' ? 'activityRow' : 'activityWarningRow'}
      style={[
        a.px_lg,
        // Rows' padding together makes the gap between them.
        a.py_md,
        {gap: HEADER_GAP},
        position === 0 && a.pt_2xl,
        // A little more room after a group's list.
        layout && {paddingBottom: a.pb_md.paddingBottom + 8},
        divider && [a.border_b, t.atoms.border_contrast_low],
      ]}>
      {row.kind === 'card' ? (
        <ActivityCard row={row} layout={layout} position={position} />
      ) : (
        <ActivityWarning />
      )}
    </View>
  )
}

function ActivityCard({
  row,
  layout,
  position,
}: {
  row: ActivityCardRow
  /** What shows below the card, from `getActivityGroupLayout`. */
  layout: ActivityGroupLayout | undefined
  position: number
}) {
  return (
    <>
      <ActivityHeader row={row} position={position} />
      <ActivityContentHider moderation={row.moderation}>
        <AtmosphereContentItem
          item={getActivityCardMetric(
            row,
            row.content,
            position,
            row.groupItems ? 0 : undefined,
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
      {layout && (
        <ActivityGroupList row={row} layout={layout} position={position} />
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
  enableAuthorBylineFallback = false,
}: {
  content: AtmosphereContent
  /** Shown in an article's social proof. */
  recommenders?: DocumentRecommenders
  /** For recommended items: articles without a publication show their author. */
  enableAuthorBylineFallback?: boolean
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
          view={content.view}
          recommenders={recommenders}
          enableAuthorBylineFallback={enableAuthorBylineFallback}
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
      return <PhotoCard view={content.view} onPressCallback={onPress} />
    // Livestreams only show in the live now row, never as activity.
    case 'livestream':
      return null
  }
}
