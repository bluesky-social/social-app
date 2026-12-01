import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {AppCard} from '#/screens/Atmosphere/components/AppCard'
import {EXPLORE_SECTION_PADDING} from '#/screens/Atmosphere/const'
import {type FeaturedApp} from '#/screens/Atmosphere/data/exploreData'
import {getAppMetric} from '#/screens/Atmosphere/metrics/apps'
import {atoms as a} from '#/alf'
import * as Gallery from '#/components/Gallery'
import {ExploreSectionHeader} from './ExploreSectionHeader'

const CARD_WIDTH = 320

export function FeaturedApps({
  apps,
  onPressSeeMore,
}: {
  apps: FeaturedApp[]
  onPressSeeMore?: () => void
}) {
  const {t: l} = useLingui()

  if (!apps.length) return null

  return (
    <View style={[a.gap_md, {paddingHorizontal: EXPLORE_SECTION_PADDING}]}>
      <ExploreSectionHeader
        title={l`Featured apps`}
        seeMore={
          onPressSeeMore
            ? {label: l`See more apps`, onPress: onPressSeeMore}
            : undefined
        }
      />
      <Gallery.Root
        snapToItems
        stretch
        label={l`Featured apps`}
        testID="atmosphereAppsGallery"
        footer={<Gallery.PageDots testID="atmosphereAppsGallery-dots" />}>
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
