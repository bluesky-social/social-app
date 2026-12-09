import {View} from 'react-native'
import {Image} from 'expo-image'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {AppCard} from '#/screens/Atmosphere/components/AppCard'
import {
  type FeaturedApp,
  getAtmosphereApps,
  getAtmosphereExploreApps,
} from '#/screens/Atmosphere/data/exploreData'
import {useAtmosphereAppsQuery} from '#/screens/Atmosphere/data/useAtmosphereAppsQuery'
import {useAtmosphereExploreQuery} from '#/screens/Atmosphere/data/useAtmosphereExploreQuery'
import {getAppMetric} from '#/screens/Atmosphere/metrics/apps'
import {useAtmosphereMetricContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import * as Gallery from '#/components/Gallery'
import {Window_Stroke2_Corner2_Rounded as AppsIcon} from '#/components/icons/Window'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import * as Skeleton from '#/components/Skeleton'
import {useAnalytics} from '#/analytics'
import {InterstitialFrame, InterstitialViewMoreCard} from './Interstitial'

const CARD_WIDTH = 320
const VIEW_MORE_CARD_WIDTH = 240
const LOGO_SIZE = 56
const PREVIEW_LOGO_SIZE = 48
const PREVIEW_LOGO_COUNT = 6

/**
 * Featured apps, with a skeleton while they load. Uses the Explore query for
 * now, shared with the other interstitials. With `onPressSeeMore`, the
 * carousel ends with a card linking to the full catalog.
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

  return (
    <InterstitialFrame
      testID="activityFeedFeaturedApps"
      icon={AppsIcon}
      title={l`Featured apps`}>
      {isPending ? (
        <FeaturedAppsSkeleton />
      ) : (
        <FeaturedApps apps={apps} onPressSeeMore={onPressSeeMoreWithMetric} />
      )}
    </InterstitialFrame>
  )
}

/** Lays out like the loaded carousel, so nothing jumps when it loads. */
function FeaturedAppsSkeleton() {
  const {t: l} = useLingui()

  return (
    <View
      testID="activityFeedFeaturedAppsSkeleton"
      accessibilityRole="progressbar"
      accessibilityLabel={l`Loading featured apps`}
      accessibilityHint=""
      style={[a.flex_row, a.gap_sm, a.px_lg, a.overflow_hidden]}>
      <AppCardSkeleton />
      <AppCardSkeleton />
    </View>
  )
}

function AppCardSkeleton() {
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
  onPressSeeMore,
}: {
  apps: FeaturedApp[]
  onPressSeeMore?: () => void
}) {
  const {t: l} = useLingui()

  if (!apps.length) return null

  return (
    <View style={a.px_lg}>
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
        {onPressSeeMore ? (
          <Gallery.Item key="viewMore">
            {focusProps => (
              <View style={[a.flex_grow, {width: VIEW_MORE_CARD_WIDTH}]}>
                <ViewMoreApps
                  featuredIds={apps.map(app => app.id)}
                  onPress={onPressSeeMore}
                  focusProps={focusProps}
                />
              </View>
            )}
          </Gallery.Item>
        ) : undefined}
      </Gallery.Root>
    </View>
  )
}

/**
 * Previews the full catalog with a grid of logos, favoring apps that aren't
 * already in the carousel, and how many apps there are. Shows placeholder
 * logos while the catalog loads, and just the title if it fails.
 */
function ViewMoreApps({
  featuredIds,
  onPress,
  focusProps,
}: {
  featuredIds: string[]
  onPress: () => void
  focusProps: Gallery.ItemFocusProps
}) {
  const {t: l} = useLingui()
  const {data, isPending} = useAtmosphereAppsQuery()
  const catalog = data ? getAtmosphereApps(data) : []
  const withLogos = catalog.flatMap(app =>
    app.id && app.logo ? [{id: app.id, uri: app.logo}] : [],
  )
  const logos = [
    ...withLogos.filter(logo => !featuredIds.includes(logo.id)),
    ...withLogos.filter(logo => featuredIds.includes(logo.id)),
  ].slice(0, PREVIEW_LOGO_COUNT)
  const count = catalog.length
  // Rounds down to the nearest 10 once there are enough to sound like a lot.
  const description = !count
    ? undefined
    : count < 10
      ? l({
          message: plural(count, {
            one: '# app in the Atmosphere',
            other: '# apps in the Atmosphere',
          }),
          comment: 'How many apps are in the Atmosphere apps catalog.',
        })
      : l({
          message: plural(Math.floor(count / 10) * 10, {
            one: '#+ app in the Atmosphere',
            other: '#+ apps in the Atmosphere',
          }),
          comment:
            'At least this many apps are in the Atmosphere apps catalog, rounded down to a multiple of 10, e.g. "90+ apps in the Atmosphere".',
        })

  return (
    <InterstitialViewMoreCard
      testID="activityFeedFeaturedAppsViewMore"
      label={l`View all apps`}
      title={l`View more apps`}
      description={description}
      preview={
        isPending ? (
          <LogoGrid />
        ) : logos.length ? (
          <LogoGrid logos={logos} />
        ) : undefined
      }
      onPress={onPress}
      focusProps={focusProps}
    />
  )
}

/** Up to two rows of three logos. Placeholder tiles without `logos`. */
function LogoGrid({logos}: {logos?: {id: string; uri: string}[]}) {
  const tiles = logos ?? Array.from({length: PREVIEW_LOGO_COUNT}, () => null)

  return (
    <View
      style={[
        a.flex_row,
        a.flex_wrap,
        a.justify_center,
        a.gap_sm,
        // Three logos and the two `gap_sm` (8) gaps between them.
        {maxWidth: PREVIEW_LOGO_SIZE * 3 + 8 * 2},
      ]}>
      {tiles.map((logo, index) =>
        logo ? (
          <View
            key={logo.id}
            style={[
              a.relative,
              {width: PREVIEW_LOGO_SIZE, height: PREVIEW_LOGO_SIZE},
            ]}>
            <Image
              source={logo.uri}
              contentFit="cover"
              accessible={false}
              style={[
                a.rounded_md,
                {width: PREVIEW_LOGO_SIZE, height: PREVIEW_LOGO_SIZE},
              ]}
            />
            <MediaInsetBorder style={a.rounded_md} />
          </View>
        ) : (
          <Skeleton.Block
            key={index}
            style={[
              a.rounded_md,
              {width: PREVIEW_LOGO_SIZE, height: PREVIEW_LOGO_SIZE},
            ]}
          />
        ),
      )}
    </View>
  )
}
