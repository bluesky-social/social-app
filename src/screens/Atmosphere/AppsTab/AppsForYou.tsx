import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {
  FeaturedApps,
  FeaturedAppsSkeleton,
} from '#/screens/Atmosphere/ActivityTab/components/FeaturedAppsInterstitial'
import {AppListHeader} from '#/screens/Atmosphere/AppsTab/AppListHeader'
import {getFeaturedAppsHalf} from '#/screens/Atmosphere/AppsTab/featuredApps'
import {
  getKnownFollowerCount,
  sortByKnownFollowers,
} from '#/screens/Atmosphere/AppsTab/sortApps'
import {
  type AtmosphereApp,
  useAtmosphereFeaturedAppsQuery,
} from '#/screens/Atmosphere/AppsTab/useAtmosphereAppsQuery'
import {atoms as a} from '#/alf'
import {type AppMetric, getAppMetric} from '#/components/atmosphere/apps/utils'
import {type SeenCarousel} from '#/components/atmosphere/metrics/context'
import * as Gallery from '#/components/Gallery'

/** How many apps each list section shows. */
const SECTION_SIZE = 5

/** A row in the Apps tab's list. */
export type AppsTabRow =
  | {kind: 'featured'; key: string}
  | {kind: 'sectionHeader'; key: string; section: 'popular' | 'latest'}
  | {
      kind: 'app'
      key: string
      app: AtmosphereApp
      metric: AppMetric
      /** The app's place in a ranked list. */
      rank?: number
    }

/**
 * The For you tab's rows: featured apps, then short lists picked from the
 * catalog, each with a header.
 */
export function getForYouRows(apps: AtmosphereApp[]): AppsTabRow[] {
  const section = (
    forYouSection: 'popular' | 'latest',
    sectionApps: AtmosphereApp[],
    ranked: boolean,
  ): AppsTabRow[] =>
    sectionApps.length
      ? [
          {
            kind: 'sectionHeader',
            key: forYouSection,
            section: forYouSection,
          },
          ...sectionApps.map((app, index) => ({
            kind: 'app' as const,
            key: `${forYouSection}:${app.id}`,
            app,
            rank: ranked ? index + 1 : undefined,
            metric: {
              ...getAppMetric({app, position: index, selectedCategory: 'all'}),
              forYouSection,
            },
          })),
        ]
      : []

  return [
    {kind: 'featured', key: 'featured'},
    ...section('popular', getPopularApps(apps), true),
    ...section('latest', getLatestApps(apps), false),
  ]
}

/** The featured apps carousel, hidden if there are none. */
export function FeaturedSection({
  seenCarousel,
}: {
  /** Set once the row is seen, so the cards log impressions. */
  seenCarousel?: SeenCarousel
}) {
  const {t: l} = useLingui()
  const {data, isPending} = useAtmosphereFeaturedAppsQuery()
  const apps = getFeaturedAppsHalf(data ?? [], 'second')

  if (!isPending && !apps.length) return null

  return (
    // Lets the carousel scroll to the tab's edges, past the header's padding.
    <Gallery.Bleed>
      {/* Extra space below the pills, to set the sections apart. */}
      <View
        testID="atmosphereAppsFeatured"
        style={[a.gap_md, a.pt_sm, a.pb_md]}>
        <AppListHeader
          title={l({
            message: 'Featured',
            comment: 'Heading for a carousel of apps picked by Bluesky.',
          })}
        />
        {isPending ? (
          <FeaturedAppsSkeleton />
        ) : (
          <FeaturedApps
            apps={apps}
            metric={{selectedCategory: 'all', forYouSection: 'featured'}}
            seenCarousel={seenCarousel}
          />
        )}
      </View>
    </Gallery.Bleed>
  )
}

/** The header above a For you list section. */
export function SectionHeader({section}: {section: 'popular' | 'latest'}) {
  const {t: l} = useLingui()

  return (
    <View testID={`atmosphereApps-${section}`} style={[a.pt_lg, a.pb_xs]}>
      <AppListHeader
        title={
          section === 'popular'
            ? l`Popular with people you follow`
            : l({
                message: 'Latest',
                comment:
                  'Heading for the apps that most recently joined Bluesky.',
              })
        }
      />
    </View>
  )
}

/** The apps the most of the viewer's follows follow. */
export function getPopularApps(apps: AtmosphereApp[]) {
  return sortByKnownFollowers(
    apps.filter(app => getKnownFollowerCount(app) > 0),
  ).slice(0, SECTION_SIZE)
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
