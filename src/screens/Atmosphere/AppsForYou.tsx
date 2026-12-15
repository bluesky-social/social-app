import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {
  FeaturedApps,
  FeaturedAppsSkeleton,
} from '#/screens/Atmosphere/ActivityTab/interstitials/FeaturedAppsInterstitial'
import {AppListCard} from '#/screens/Atmosphere/components/AppCard/AppListCard'
import {AppListHeader} from '#/screens/Atmosphere/components/AppListHeader'
import {getFeaturedAppsHalf} from '#/screens/Atmosphere/data/featuredApps'
import {
  type AtmosphereApp,
  useAtmosphereFeaturedAppsQuery,
} from '#/screens/Atmosphere/data/useAtmosphereAppsQuery'
import {getAppMetric} from '#/screens/Atmosphere/metrics/apps'
import {atoms as a} from '#/alf'
import * as Gallery from '#/components/Gallery'

/** How many apps each list section shows. */
const SECTION_SIZE = 5

/** The For you tab: featured apps, then short lists picked from the catalog. */
export function AppsForYou({apps}: {apps: AtmosphereApp[]}) {
  const {t: l} = useLingui()
  const popular = getPopularApps(apps)
  const latest = getLatestApps(apps)

  return (
    // Extra space below the pills, to set the sections apart.
    <View style={[a.gap_lg, a.pt_sm]}>
      <FeaturedSection />
      {popular.length ? (
        <AppListSection
          testID="atmosphereAppsPopular"
          title={l`Popular with people you follow`}
          apps={popular}
          ranked
        />
      ) : undefined}
      {latest.length ? (
        <AppListSection
          testID="atmosphereAppsLatest"
          title={l({
            message: 'Latest',
            comment: 'Heading for the apps that most recently joined Bluesky.',
          })}
          apps={latest}
        />
      ) : undefined}
    </View>
  )
}

/** The featured apps carousel, hidden if there are none. */
function FeaturedSection() {
  const {t: l} = useLingui()
  const {data, isPending} = useAtmosphereFeaturedAppsQuery()
  const apps = getFeaturedAppsHalf(data ?? [], 'second')

  if (!isPending && !apps.length) return null

  return (
    // Lets the carousel scroll to the tab's edges, past the header's padding.
    <Gallery.Bleed>
      <View testID="atmosphereAppsFeatured" style={[a.gap_md]}>
        <AppListHeader
          title={l({
            message: 'Featured',
            comment: 'Heading for a carousel of apps picked by Bluesky.',
          })}
        />
        {isPending ? <FeaturedAppsSkeleton /> : <FeaturedApps apps={apps} />}
      </View>
    </Gallery.Bleed>
  )
}

function AppListSection({
  testID,
  title,
  apps,
  ranked = false,
}: {
  testID: string
  title: string
  apps: AtmosphereApp[]
  /** Numbers the apps, for lists in a meaningful order. */
  ranked?: boolean
}) {
  return (
    <View testID={testID} style={[a.gap_xs]}>
      <AppListHeader title={title} />
      <View>
        {apps.map((app, index) => (
          <AppListCard
            key={app.id}
            app={app}
            rank={ranked ? index + 1 : undefined}
            metric={getAppMetric({
              app,
              position: index,
              selectedCategory: 'all',
            })}
          />
        ))}
      </View>
    </View>
  )
}

/** The apps the most of the viewer's follows follow. */
export function getPopularApps(apps: AtmosphereApp[]) {
  const knownCount = (app: AtmosphereApp) =>
    app.profile?.viewer?.knownFollowers?.count ?? 0
  return apps
    .filter(app => knownCount(app) > 0)
    .sort((x, y) => knownCount(y) - knownCount(x))
    .slice(0, SECTION_SIZE)
}

/** The apps whose Bluesky accounts are newest. */
export function getLatestApps(apps: AtmosphereApp[]) {
  const createdAt = (app: AtmosphereApp) =>
    Date.parse(app.profile?.createdAt ?? '')
  return apps
    .filter(app => !Number.isNaN(createdAt(app)))
    .sort((x, y) => createdAt(y) - createdAt(x))
    .slice(0, SECTION_SIZE)
}
