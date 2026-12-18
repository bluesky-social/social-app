import {type GestureResponderEvent, View} from 'react-native'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {makeProfileLink} from '#/lib/routes/links'
import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useTheme, web} from '#/alf'
import {type AppMetric} from '#/components/atmosphere/apps/utils'
import {
  AtmosphereMetricsRestore,
  useAtmosphereMetricContext,
  useAtmosphereMetricsSnapshot,
} from '#/components/atmosphere/metrics/context'
import {ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ArrowIcon} from '#/components/icons/Square'
import {isClickEventWithMetaKey, Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'
import {AppBanner} from './AppBanner'
import {AppFollowers, AppIdentity} from './AppCardParts'

export function AppDialog({
  control,
  app,
  metric,
}: {
  control: Dialog.DialogOuterProps['control']
  app: app.bsky.unspecced.getAtmosphereApps.AppCard
  metric: AppMetric
}) {
  const {t: l} = useLingui()
  const metricsSnapshot = useAtmosphereMetricsSnapshot()
  return (
    <Dialog.Outer control={control} nativeOptions={{preventExpansion: true}}>
      <Dialog.Handle />
      <Dialog.ScrollableInner
        label={l`${app.title} details`}
        style={[a.overflow_hidden, web({maxWidth: 440, borderRadius: 24})]}
        contentContainerStyle={[a.p_lg]}>
        <AtmosphereMetricsRestore
          snapshot={metricsSnapshot}
          surface="appDialog">
          <AppDialogInner app={app} metric={metric} />
        </AtmosphereMetricsRestore>
      </Dialog.ScrollableInner>
    </Dialog.Outer>
  )
}

function AppDialogInner({
  app,
  metric,
}: {
  app: app.bsky.unspecced.getAtmosphereApps.AppCard
  metric: AppMetric
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const logPress = (
    event:
      | 'atmosphere:appDialog:websitePressed'
      | 'atmosphere:appDialog:profilePressed',
  ) => {
    if (!metricContext) return
    ax.metric(event, {...metricContext, ...metric})
  }
  const {close} = Dialog.useDialogContext()
  const openLink = useOpenLink()
  const navigation = useNavigation<NavigationProp>()
  const {profile, url} = app

  /*
   * Links keep real hrefs for semantics, but navigation must wait for the
   * dialog to finish closing, so we take over the press from Link.
   */
  const closeThen = (e: GestureResponderEvent, action: () => void) => {
    // Modified clicks open a new tab via Link; keep the dialog open.
    if (isClickEventWithMetaKey(e)) return
    e.preventDefault()
    close(action)
    return false as const
  }

  return (
    <View style={[a.gap_lg]}>
      <View style={a.relative}>
        <AppBanner source={app.banner} />
        <Dialog.Close />
      </View>
      <View style={[a.px_2xs, a.gap_lg]}>
        <AppIdentity app={app} size="lg" />
        {app.description ? (
          <Text
            emoji
            style={[a.text_md, a.leading_snug, t.atoms.text_contrast_high]}>
            {app.description}
          </Text>
        ) : undefined}
        <AppFollowers profile={profile} />
        {url || profile ? (
          <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
            {url ? (
              <Link
                testID="appDialogVisit"
                to={url}
                label={l`Visit the ${app.title} website`}
                color="primary"
                size="large"
                style={[a.flex_1, a.justify_center, {minWidth: 130}]}
                onPress={e => {
                  logPress('atmosphere:appDialog:websitePressed')
                  return closeThen(e, () => openLink(url))
                }}>
                <ButtonText>{l`Website`}</ButtonText>
                <ButtonIcon icon={ArrowIcon} position="right" />
              </Link>
            ) : undefined}
            {profile ? (
              <Link
                testID="appDialogProfile"
                to={makeProfileLink(profile)}
                label={l`View profile`}
                color="secondary"
                size="large"
                style={[a.flex_1, a.justify_center, {minWidth: 180}]}
                onPress={e => {
                  logPress('atmosphere:appDialog:profilePressed')
                  return closeThen(e, () =>
                    navigation.navigate('Profile', {name: profile.did}),
                  )
                }}>
                <ButtonText>{l`View profile`}</ButtonText>
              </Link>
            ) : undefined}
          </View>
        ) : undefined}
      </View>
    </View>
  )
}
