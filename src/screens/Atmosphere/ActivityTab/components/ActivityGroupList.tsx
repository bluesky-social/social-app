import {View} from 'react-native'

import {ActivityContentCard} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentCard'
import {ActivityContentHider} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentHider'
import {MoreRow} from '#/screens/Atmosphere/ActivityTab/components/MoreRow'
import {HEADER_GAP} from '#/screens/Atmosphere/ActivityTab/const'
import {type ActivityGroupLayout} from '#/screens/Atmosphere/ActivityTab/data/groupLayout'
import {getActivityCardMetric} from '#/screens/Atmosphere/ActivityTab/data/metrics'
import {type ActivityCardRow} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {atoms as a} from '#/alf'
import {AtmosphereContentItem} from '#/components/atmosphere/metrics/context'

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
            <ActivityContentCard variant="compact" content={item.content} />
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
