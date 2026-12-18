import {View} from 'react-native'

import {ActivityContentHider} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentHider'
import {MoreRow} from '#/screens/Atmosphere/ActivityTab/components/MoreRow'
import {HEADER_GAP} from '#/screens/Atmosphere/ActivityTab/const'
import {type ActivityGroupLayout} from '#/screens/Atmosphere/ActivityTab/data/groupLayout'
import {getActivityCardMetric} from '#/screens/Atmosphere/ActivityTab/data/metrics'
import {type ActivityCardRow} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {atoms as a} from '#/alf'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {useAtmosphereFeedback} from '#/components/atmosphere/feedFeedback'
import {
  AtmosphereContentItem,
  useLogContentPress,
} from '#/components/atmosphere/metrics/context'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {Document} from '#/components/atmosphere/standardSite/Document'
import {PublicationCard} from '#/components/atmosphere/standardSite/PublicationCard'

/**
 * The rest of an actor group, below its lead card: compact cards, then a row
 * that opens the others. See `getActivityGroupLayout` for what shows.
 */
export function ActivityGroupList({
  row,
  layout,
  position,
}: {
  row: ActivityCardRow
  layout: ActivityGroupLayout
  position: number
}) {
  return (
    <View
      testID="activityGroupList"
      style={[
        a.gap_sm,
        // Stacks the cards as closely under the lead card as each other.
        {marginTop: a.gap_sm.gap - HEADER_GAP},
      ]}>
      {layout.compact.map((item, i) => (
        <ActivityContentHider key={item.uri} moderation={item.moderation}>
          <AtmosphereContentItem
            item={getActivityCardMetric(row, item.content, position, i + 1)}>
            <ActivityContentCompactCard content={item.content} />
          </AtmosphereContentItem>
        </ActivityContentHider>
      ))}
      {layout.more && (
        <MoreRow
          row={row}
          position={position}
          uris={layout.more.uris}
          items={layout.more.items}
        />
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
    case 'publication':
      return (
        <PublicationCard
          variant="compact"
          view={content.view}
          onPressCallback={onPress}
          onShareCallback={onShare}
        />
      )
    case 'gallery':
      return (
        <PhotoCard
          variant="compact"
          view={content.view}
          onPressCallback={onPress}
        />
      )
    // Livestreams only show in the live now row.
    case 'livestream':
      return null
  }
}
