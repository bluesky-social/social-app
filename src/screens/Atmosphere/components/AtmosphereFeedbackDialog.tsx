import {useLingui} from '@lingui/react/macro'

import {type AtmosphereTab} from '#/screens/Atmosphere/metrics/types'
import {type DialogControlProps} from '#/components/Dialog'
import {FeedbackDialog} from '#/components/FeedbackDialog'
import {useAnalytics} from '#/analytics'

export function AtmosphereFeedbackDialog({
  control,
  tab,
}: {
  control: DialogControlProps
  tab: AtmosphereTab
}) {
  const {t: l} = useLingui()
  const ax = useAnalytics()

  return (
    <FeedbackDialog
      control={control}
      testID="atmosphereFeedbackDialog"
      source="atmosphere"
      title={l`Share feedback`}
      description={l`We’d love to hear about your experience exploring the Atmosphere!`}
      contexts={{atmosphere: {tab, entryPoint: 'screen-header'}}}
      onSuccess={({feedbackLength}) => {
        ax.metric('atmosphere:feedback:submit', {tab, feedbackLength})
      }}
    />
  )
}
