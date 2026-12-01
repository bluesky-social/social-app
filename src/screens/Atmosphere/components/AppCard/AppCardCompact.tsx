import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {type AppMetric} from '#/screens/Atmosphere/metrics/apps'
import {useAtmosphereMetricContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {Button} from '#/components/Button'
import {useDialogControl} from '#/components/Dialog'
import {type ItemFocusProps} from '#/components/Gallery'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'
import {AppIdentity} from './AppCardParts'
import {AppDialog} from './AppDialog'
import {AppKnownFollowers} from './AppKnownFollowers'

/** The entire compact card opens the app's detail sheet. */
export function AppCardCompact({
  app,
  metric,
  focusProps,
}: {
  app: app.bsky.unspecced.getAtmosphereApps.AppCard
  metric: AppMetric
  focusProps?: ItemFocusProps
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const control = useDialogControl()

  if (!app.title) return null

  return (
    <>
      <Button
        testID="appCardCompact"
        label={l`View details for ${app.title}`}
        accessibilityHint=""
        onPress={() => {
          if (metricContext) {
            ax.metric('atmosphere:app:detailsOpened', {
              ...metricContext,
              ...metric,
            })
          }
          control.open()
        }}
        ref={focusProps?.focusRef}
        tabIndex={focusProps?.tabIndex}
        onFocus={focusProps?.onFocus}
        style={[
          a.w_full,
          a.overflow_hidden,
          a.border,
          t.atoms.bg_contrast_25,
          t.atoms.border_contrast_low,
          {borderRadius: 24},
        ]}>
        {({hovered, pressed}) => (
          <View
            style={[
              a.w_full,
              a.p_md,
              {gap: 10},
              (hovered || pressed) && t.atoms.bg_contrast_50,
            ]}>
            <AppIdentity app={app} size="sm" />
            {app.description ? (
              <Text
                emoji
                numberOfLines={2}
                style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
                {app.description}
              </Text>
            ) : undefined}
            {app.profile && <AppKnownFollowers profile={app.profile} />}
          </View>
        )}
      </Button>
      <AppDialog control={control} app={app} metric={metric} />
    </>
  )
}
