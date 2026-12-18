import {View} from 'react-native'
import {Trans} from '@lingui/react/macro'

import {ActivityContentCard} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentCard'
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
import {AtmosphereContentItem} from '#/components/atmosphere/metrics/context'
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
