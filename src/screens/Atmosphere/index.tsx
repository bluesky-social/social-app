import {useRef} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
} from '#/lib/routes/types'
import {Pager, type PagerRef} from '#/view/com/pager/Pager'
import {TabBar} from '#/view/com/pager/TabBar'
import {NotFoundScreen} from '#/view/screens/NotFound'
import {BetaFeaturesFeedbackDialog} from '#/screens/Settings/components/BetaFeaturesFeedbackDialog'
import {atoms as a, useTheme, web} from '#/alf'
import {AboutAtmosphereDialog} from '#/components/atmosphere/Dialogs/AboutAtmosphereDialog'
import {AtmosphereMetricsScope} from '#/components/atmosphere/metrics/context'
import {type AtmosphereTab} from '#/components/atmosphere/metrics/types'
import {Button, ButtonIcon} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {Beaker_Stroke2_Corner2_Rounded as BeakerIcon} from '#/components/icons/Beaker'
import {CircleInfo_Stroke2_Corner0_Rounded as InfoIcon} from '#/components/icons/CircleInfo'
import * as Layout from '#/components/Layout'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {ActivityTab} from './ActivityTab'
import {AtmosphereAppsTab} from './AppsTab'
import {useTabMetrics} from './metrics/useTabMetrics'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'Atmosphere'>

type TabHandle = {scrollToTopAndRefresh: () => void}

/** In pager order, matching the sections below. */
const TABS: AtmosphereTab[] = ['combined', 'apps']
const APPS_TAB_INDEX = TABS.indexOf('apps')

export function AtmosphereScreen({}: Props) {
  const ax = useAnalytics()

  if (!ax.features.enabled(ax.features.AtmosphereScreenEnable)) {
    return <NotFoundScreen />
  }

  return <AtmosphereScreenInner />
}

function AtmosphereScreenInner() {
  const ax = useAnalytics()
  const t = useTheme()
  const {t: l} = useLingui()
  const pagerRef = useRef<PagerRef>(null)
  const activityTabRef = useRef<TabHandle>(null)
  const appsTabRef = useRef<TabHandle>(null)
  const tabRefs = [activityTabRef, appsTabRef]
  const tabMetrics = useTabMetrics(TABS)
  const aboutDialogControl = Dialog.useDialogControl()
  const feedbackDialogControl = Dialog.useDialogControl()
  const feedbackFeatures = [
    {key: ax.features.AtmosphereScreenEnable, name: l`Atmosphere Screen`},
  ]

  const sections = [
    {
      title: l`Activity`,
      component: (
        <ActivityTab
          ref={activityTabRef}
          onPressSeeMoreApps={() => pagerRef.current?.setPage(APPS_TAB_INDEX)}
        />
      ),
    },
    {title: l`Apps`, component: <AtmosphereAppsTab ref={appsTabRef} />},
  ]

  return (
    <Layout.Screen testID="atmosphereScreen">
      <Pager
        ref={pagerRef}
        testID="atmospherePager"
        initialPage={0}
        onPageSelected={tabMetrics.onPageSelected}
        renderTabBar={props => (
          <Layout.Center style={[a.z_10, web([a.sticky, {top: 0}])]}>
            <Layout.Header.Outer noBottomBorder>
              <Layout.Header.BackButton />
              <Layout.Header.Content align="left">
                <View style={[a.flex_row, a.align_center, a.gap_sm]}>
                  <Layout.Header.TitleText style={a.flex_shrink}>
                    <Trans>Atmosphere</Trans>
                  </Layout.Header.TitleText>
                  <View
                    testID="atmosphereBetaBadge"
                    style={[
                      a.flex_shrink_0,
                      a.px_sm,
                      a.py_xs,
                      a.rounded_full,
                      {backgroundColor: t.palette.primary_100},
                    ]}>
                    <Text
                      style={[
                        a.text_xs,
                        a.font_semi_bold,
                        a.leading_tight,
                        {color: t.palette.primary_600},
                      ]}>
                      <Trans>Beta</Trans>
                    </Text>
                  </View>
                </View>
              </Layout.Header.Content>
              <Layout.Header.Slot>
                <Button
                  testID="atmosphereFeedbackButton"
                  label={l`Share feedback about the Atmosphere`}
                  accessibilityHint={l`Opens a feedback form`}
                  color="secondary"
                  size="small"
                  shape="round"
                  hitSlop={{...HITSLOP_10, right: 4}}
                  style={a.bg_transparent}
                  onPress={() => {
                    ax.metric('atmosphere:feedback:open', {
                      tab: TABS[tabMetrics.page],
                    })
                    ax.metric('betaFeatures:feedback:open', {
                      betaFeatureKeys: feedbackFeatures.map(
                        feature => feature.key,
                      ),
                    })
                    feedbackDialogControl.open()
                  }}>
                  <ButtonIcon icon={BeakerIcon} size="lg" />
                </Button>
              </Layout.Header.Slot>
              <Layout.Header.Slot>
                <Button
                  testID="atmosphereInfoButton"
                  label={l`About the Atmosphere`}
                  accessibilityHint={l`Opens a dialog with more information about the Atmosphere`}
                  color="secondary"
                  size="small"
                  shape="round"
                  hitSlop={{...HITSLOP_10, left: 4}}
                  style={a.bg_transparent}
                  onPress={() => {
                    ax.metric('atmosphere:info:press', {})
                    aboutDialogControl.open()
                  }}>
                  <ButtonIcon icon={InfoIcon} size="lg" />
                </Button>
              </Layout.Header.Slot>
            </Layout.Header.Outer>
            <TabBar
              testID="atmosphereTabBar"
              items={sections.map(section => section.title)}
              {...props}
              // Pressing the tab already selected goes back to its top.
              onPressSelected={index =>
                tabRefs[index]?.current?.scrollToTopAndRefresh()
              }
            />
          </Layout.Center>
        )}>
        {sections.map((section, index) => (
          <View key={section.title} style={a.flex_1}>
            <AtmosphereMetricsScope
              tab={TABS[index]}
              surface="tab"
              isActive={tabMetrics.isShowing && tabMetrics.page === index}>
              {section.component}
            </AtmosphereMetricsScope>
          </View>
        ))}
      </Pager>
      <AboutAtmosphereDialog control={aboutDialogControl} />
      <BetaFeaturesFeedbackDialog
        control={feedbackDialogControl}
        betaFeatures={feedbackFeatures}
        description={l`Have some thoughts about the new Atmosphere screens? Share it here!`}
      />
    </Layout.Screen>
  )
}
