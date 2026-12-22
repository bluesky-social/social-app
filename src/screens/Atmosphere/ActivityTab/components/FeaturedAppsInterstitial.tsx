import {View} from 'react-native'
import {Image} from 'expo-image'
import {useLingui} from '@lingui/react/macro'

import {
  InterstitialFrame,
  InterstitialViewMoreCard,
} from '#/screens/Atmosphere/ActivityTab/components/Interstitial'
import {getFeaturedAppsHalf} from '#/screens/Atmosphere/AppsTab/featuredApps'
import {
  type AtmosphereApp,
  useAtmosphereAppsQuery,
  useAtmosphereFeaturedAppsQuery,
} from '#/screens/Atmosphere/AppsTab/useAtmosphereAppsQuery'
import {atoms as a} from '#/alf'
import {
  APP_FEATURED_CARD_MIN_HEIGHT,
  APP_FEATURED_CARD_WIDTH,
  AppFeaturedCard,
} from '#/components/atmosphere/apps/AppFeaturedCard'
import {type AppMetric, getAppMetric} from '#/components/atmosphere/apps/utils'
import {
  type SeenCarousel,
  useAtmosphereMetricContext,
  useLogCarouselImpressions,
} from '#/components/atmosphere/metrics/context'
import * as Gallery from '#/components/Gallery'
import {Window_Stroke2_Corner2_Rounded as AppsIcon} from '#/components/icons/Window'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import * as Skeleton from '#/components/Skeleton'
import {useAnalytics} from '#/analytics'

const VIEW_MORE_CARD_WIDTH = 240
const PREVIEW_LOGO_SIZE = 48
const PREVIEW_LOGO_COUNT = 6

/**
 * Featured apps, with a skeleton while they load. With `onPressSeeMore`, the
 * carousel ends with a card linking to the full catalog.
 */
export function FeaturedAppsInterstitial({
  seenCarousel,
  onPressSeeMore,
}: {
  /** Set once the slot is seen, so the cards log impressions. */
  seenCarousel?: SeenCarousel
  onPressSeeMore?: () => void
}) {
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const {data, isPending} = useAtmosphereFeaturedAppsQuery()
  const apps = getFeaturedAppsHalf(data ?? [], 'first')
  const onPressSeeMoreWithMetric =
    onPressSeeMore &&
    (() => {
      if (metricContext) {
        ax.metric('atmosphere:interstitial:featuredApps:seeMore', metricContext)
      }
      onPressSeeMore()
    })

  if (!isPending && !apps.length) return null

  return (
    <InterstitialFrame
      testID="activityFeedFeaturedApps"
      icon={AppsIcon}
      title={l`Featured apps`}
      subtitle={l({
        message: 'Blogging, photos, livestreams and more',
        comment: 'Under the “Featured apps” heading in the Activity feed.',
      })}>
      {isPending ? (
        <FeaturedAppsSkeleton />
      ) : (
        <FeaturedApps
          apps={apps}
          metric={{interstitial: 'featuredApps'}}
          seenCarousel={seenCarousel}
          onPressSeeMore={onPressSeeMoreWithMetric}
        />
      )}
    </InterstitialFrame>
  )
}

/** Lays out like the loaded carousel, so nothing jumps when it loads. */
export function FeaturedAppsSkeleton() {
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
  return (
    <Skeleton.Block
      style={[
        a.flex_shrink_0,
        a.rounded_lg,
        {width: APP_FEATURED_CARD_WIDTH, height: APP_FEATURED_CARD_MIN_HEIGHT},
      ]}
    />
  )
}

/**
 * A carousel of featured app cards. With `onPressSeeMore`, it ends with a card
 * linking to the full catalog.
 */
export function FeaturedApps({
  apps,
  metric: carouselMetric,
  seenCarousel,
  onPressSeeMore,
}: {
  apps: AtmosphereApp[]
  /** Where the carousel is, for metrics. */
  metric: Pick<AppMetric, 'interstitial' | 'selectedCategory' | 'forYouSection'>
  /** Set once the carousel is seen, so the cards log impressions. */
  seenCarousel?: SeenCarousel
  onPressSeeMore?: () => void
}) {
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const getMetric = (app: AtmosphereApp, position: number) => ({
    ...getAppMetric({app, position}),
    ...carouselMetric,
    hasSocialProof:
      app.profile?.followersCount != null ||
      !!app.profile?.viewer?.knownFollowers?.followers.length,
  })
  useLogCarouselImpressions(
    seenCarousel,
    apps,
    app => app.id,
    (app, position) => {
      if (metricContext) {
        ax.metric('atmosphere:appCard:impression', {
          ...metricContext,
          ...getMetric(app, position),
        })
      }
    },
  )

  if (!apps.length) return null

  return (
    <View style={a.px_lg}>
      <Gallery.Root
        snapToItems
        stretch
        label={l`Featured apps`}
        testID="atmosphereAppsGallery">
        {apps.map((app, index) => {
          const metric = getMetric(app, index)
          return (
            <Gallery.Item key={app.id} label={app.title}>
              {focusProps => (
                <View style={[a.flex_grow]}>
                  <View style={[a.flex_grow, {width: APP_FEATURED_CARD_WIDTH}]}>
                    <AppFeaturedCard
                      app={app}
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
 * Previews the catalog with a grid of logos, favoring apps that aren't
 * already in the carousel. Shows placeholder logos while the catalog loads,
 * and just the title if it fails.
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
  const {data: catalog = [], isPending} = useAtmosphereAppsQuery()
  const withLogos = catalog.flatMap(app =>
    app.logo ? [{id: app.id, uri: app.logo}] : [],
  )
  const logos = [
    ...withLogos.filter(logo => !featuredIds.includes(logo.id)),
    ...withLogos.filter(logo => featuredIds.includes(logo.id)),
  ].slice(0, PREVIEW_LOGO_COUNT)

  return (
    <InterstitialViewMoreCard
      testID="activityFeedFeaturedAppsViewMore"
      label={l`View more apps`}
      title={l`View more apps`}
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
