import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {AppCard} from '#/screens/Atmosphere/components/AppCard'
import {EXPLORE_SECTION_PADDING} from '#/screens/Atmosphere/const'
import {
  type FeaturedApp,
  getAtmosphereExploreApps,
} from '#/screens/Atmosphere/data/exploreData'
import {useAtmosphereExploreQuery} from '#/screens/Atmosphere/data/useAtmosphereExploreQuery'
import {getAppMetric} from '#/screens/Atmosphere/metrics/apps'
import {useAtmosphereMetricContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import * as Gallery from '#/components/Gallery'
import {Window_Stroke2_Corner2_Rounded as AppsIcon} from '#/components/icons/Window'
import * as Skeleton from '#/components/Skeleton'
import {useAnalytics} from '#/analytics'
import {InterstitialFrame, InterstitialHeader} from './Interstitial'

const CARD_WIDTH = 320
const LOGO_SIZE = 56

/**
 * Explore's featured apps, with a skeleton while they load. Uses Explore's
 * query for now, so whichever tab loads first fills the other.
 */
export function FeaturedAppsInterstitial({
  onPressSeeMore,
}: {
  onPressSeeMore?: () => void
}) {
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const {data, isPending} = useAtmosphereExploreQuery()
  const apps = data ? getAtmosphereExploreApps(data) : []
  const onPressSeeMoreWithMetric =
    onPressSeeMore &&
    (() => {
      if (metricContext) {
        ax.metric('atmosphere:section:seeMore', {
          ...metricContext,
          section: 'apps',
          destinationTab: 'apps',
        })
      }
      onPressSeeMore()
    })

  if (!isPending && !apps.length) return null

  const header = (
    <InterstitialHeader
      icon={AppsIcon}
      title={l`Featured apps`}
      viewAll={
        onPressSeeMoreWithMetric && {
          label: l`View all apps`,
          testID: 'combinedFeaturedAppsViewAll',
          onPress: onPressSeeMoreWithMetric,
        }
      }
    />
  )

  return (
    <InterstitialFrame testID="combinedFeaturedApps">
      {isPending ? (
        <FeaturedAppsSkeleton header={header} />
      ) : (
        <FeaturedApps apps={apps} header={header} />
      )}
    </InterstitialFrame>
  )
}

/** Lays out like the loaded carousel, so nothing jumps when it loads. */
function FeaturedAppsSkeleton({header}: {header: React.ReactNode}) {
  const {t: l} = useLingui()

  return (
    <View
      testID="combinedFeaturedAppsSkeleton"
      accessibilityRole="progressbar"
      accessibilityLabel={l`Loading featured apps`}
      accessibilityHint=""
      style={a.overflow_hidden}>
      <View style={[a.gap_md, {paddingHorizontal: EXPLORE_SECTION_PADDING}]}>
        {header}
        <View style={[a.flex_row, a.gap_sm]}>
          <AppCardSkeleton />
          <AppCardSkeleton />
        </View>
      </View>
    </View>
  )
}

export function AppCardSkeleton() {
  const t = useTheme()

  return (
    <View
      style={[
        a.flex_shrink_0,
        a.p_md,
        a.gap_md,
        t.atoms.bg,
        {width: CARD_WIDTH, borderRadius: 24},
      ]}>
      <Skeleton.Block style={[a.w_full, a.rounded_lg, {aspectRatio: 2.15}]} />
      <View style={[a.flex_row, a.align_center, a.gap_md, a.pt_xs]}>
        <Skeleton.Block style={{width: LOGO_SIZE, height: LOGO_SIZE}} />
        <Skeleton.Col style={[a.gap_2xs]}>
          <Skeleton.Text style={[a.text_lg, {width: 120}]} />
          <Skeleton.Text style={[a.text_sm, {width: 160}]} />
        </Skeleton.Col>
      </View>
      <View style={[a.gap_sm]}>
        <View>
          <Skeleton.Text style={[a.text_sm, a.w_full]} />
          <Skeleton.Text style={[a.text_sm, {width: 180}]} />
        </View>
        <Skeleton.Row style={[a.align_center, a.gap_xs]}>
          <Skeleton.Circle size={18} />
          <Skeleton.Text style={[a.text_xs, {width: 160}]} />
        </Skeleton.Row>
      </View>
      <View style={[a.flex_row, a.gap_sm, a.pt_xs]}>
        <Skeleton.Block style={[a.flex_1, a.rounded_full, {height: 33}]} />
        <Skeleton.Block style={[a.flex_1, a.rounded_full, {height: 33}]} />
      </View>
    </View>
  )
}

function FeaturedApps({
  apps,
  header,
}: {
  apps: FeaturedApp[]
  header: React.ReactNode
}) {
  const {t: l} = useLingui()

  if (!apps.length) return null

  return (
    <View style={[a.gap_md, {paddingHorizontal: EXPLORE_SECTION_PADDING}]}>
      {header}
      <Gallery.Root
        snapToItems
        stretch
        label={l`Featured apps`}
        testID="atmosphereAppsGallery">
        {apps.map((app, index) => {
          const metric = {
            ...getAppMetric({app, position: index}),
            hasSocialProof:
              app.profile?.followersCount != null ||
              !!app.profile?.viewer?.knownFollowers?.followers.length,
          }
          return (
            <Gallery.Item key={app.id} label={app.title}>
              {focusProps => (
                <View style={[a.flex_grow]}>
                  <View style={[a.flex_grow, {width: CARD_WIDTH}]}>
                    <AppCard
                      app={{
                        ...app,
                        $type: undefined,
                        banner: app.backgroundImage,
                      }}
                      metric={metric}
                      focusProps={focusProps}
                    />
                  </View>
                </View>
              )}
            </Gallery.Item>
          )
        })}
      </Gallery.Root>
    </View>
  )
}
