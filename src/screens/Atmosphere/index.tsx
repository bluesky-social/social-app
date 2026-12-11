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
import {Button, ButtonIcon} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {
  ArrowsDiagonalIn_Stroke2_Corner2_Rounded as InsetIcon,
  ArrowsDiagonalOut_Stroke2_Corner2_Rounded as EdgeToEdgeIcon,
} from '#/components/icons/ArrowsDiagonal'
import {Beaker_Stroke2_Corner2_Rounded as BeakerIcon} from '#/components/icons/Beaker'
import {CircleInfo_Stroke2_Corner0_Rounded as InfoIcon} from '#/components/icons/CircleInfo'
import * as Layout from '#/components/Layout'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {useAtmosphereCardLayout} from '#/storage/hooks/atmosphere-card-layout'
import {ActivityTab} from './ActivityTab'
import {AtmosphereAppsTab} from './AppsTab'
import {AtmosphereMetricsScope} from './metrics/context'
import {type AtmosphereTab} from './metrics/types'
import {useTabMetrics} from './metrics/useTabMetrics'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'Atmosphere'>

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
          onPressSeeMoreApps={() => {
            tabMetrics.onSeeMoreApps(APPS_TAB_INDEX)
            pagerRef.current?.setPage(APPS_TAB_INDEX)
          }}
        />
      ),
    },
    {title: l`Apps`, component: <AtmosphereAppsTab />},
  ]

  return (
    <Layout.Screen testID="atmosphereScreen">
      <Pager
        ref={pagerRef}
        testID="atmospherePager"
        initialPage={0}
        onTabPressed={tabMetrics.onTabPressed}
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
                <CardLayoutToggle />
              </Layout.Header.Slot>
              <Layout.Header.Slot>
                <Button
                  testID="atmosphereFeedbackButton"
                  label={l`Share feedback about the Atmosphere`}
                  accessibilityHint={l`Opens a feedback form`}
                  color="secondary"
                  size="small"
                  shape="round"
                  hitSlop={{...HITSLOP_10, left: 4, right: 4}}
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

/**
 * Switches the Activity feed between inset cards with rounded corners and
 * cards that run full width under a header. Sized and colored like the other
 * header buttons.
 */
function CardLayoutToggle() {
  const {t: l} = useLingui()
  const [layout, setLayout] = useAtmosphereCardLayout()
  const isEdge = layout === 'edge'
  return (
    <Button
      testID="atmosphereCardLayoutToggle"
      label={
        isEdge
          ? l({
              message: 'Show cards inset',
              comment:
                'Button in the Atmosphere header that switches feed cards to rounded cards with space around them.',
            })
          : l({
              message: 'Show cards edge to edge',
              comment:
                'Button in the Atmosphere header that switches feed cards to run the full width of the screen.',
            })
      }
      color="secondary"
      size="small"
      shape="round"
      hitSlop={{...HITSLOP_10, right: 4}}
      style={a.bg_transparent}
      onPress={() => setLayout(isEdge ? 'inset' : 'edge')}>
      <ButtonIcon icon={isEdge ? InsetIcon : EdgeToEdgeIcon} size="lg" />
    </Button>
  )
}
