import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {type AppMetric} from '#/screens/Atmosphere/metrics/apps'
import {useAtmosphereMetricContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {ButtonIcon, ButtonText} from '#/components/Button'
import {type ItemFocusProps} from '#/components/Gallery'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ExternalLinkIcon} from '#/components/icons/Square'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'
import {AppBanner} from './AppBanner'
import {AppFollowers, AppIdentity} from './AppCardParts'

/** Banner card with independent website and profile links. */
export function AppCard({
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
  const logPress = (
    event: 'atmosphere:app:websitePressed' | 'atmosphere:app:profilePressed',
  ) => {
    if (!metricContext) return
    ax.metric(event, {...metricContext, ...metric, source: 'featuredCard'})
  }
  const {title, url, profile} = app

  if (!title) return null

  return (
    <View
      testID="appCard"
      style={[
        a.flex_grow,
        a.w_full,
        a.p_md,
        a.gap_md,
        a.overflow_hidden,
        a.border,
        t.atoms.bg,
        t.atoms.border_contrast_low,
        {borderRadius: 24},
      ]}>
      <AppBanner source={app.banner} />
      <AppIdentity app={app} />
      {app.description ? (
        <Text
          emoji
          numberOfLines={2}
          style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
          {app.description}
        </Text>
      ) : undefined}
      <AppFollowers profile={profile} />
      {url || profile ? (
        <View style={[a.flex_row, a.gap_sm, a.mt_auto]}>
          {url ? (
            <Link
              testID="featuredAppVisit"
              to={url}
              label={l`Visit the ${title} website`}
              size="small"
              color="secondary_inverted"
              style={[a.flex_1, a.justify_center]}
              onPress={() => logPress('atmosphere:app:websitePressed')}
              ref={focusProps?.focusRef}
              tabIndex={focusProps?.tabIndex}
              onFocus={focusProps?.onFocus}>
              <ButtonText>{l`Website`}</ButtonText>
              <ButtonIcon icon={ExternalLinkIcon} position="right" />
            </Link>
          ) : undefined}
          {profile ? (
            <Link
              testID="featuredAppProfile"
              to={makeProfileLink(profile)}
              label={l`View ${title} profile`}
              size="small"
              color="secondary"
              style={[a.flex_1, a.justify_center]}
              onPress={() => logPress('atmosphere:app:profilePressed')}
              ref={url ? undefined : focusProps?.focusRef}
              tabIndex={focusProps?.tabIndex}
              onFocus={focusProps?.onFocus}>
              <ButtonText>{l`View profile`}</ButtonText>
            </Link>
          ) : undefined}
        </View>
      ) : undefined}
    </View>
  )
}
