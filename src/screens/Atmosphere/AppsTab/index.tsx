import {useEffect, useImperativeHandle, useState} from 'react'
import {RefreshControl, View} from 'react-native'
import type Animated from 'react-native-reanimated'
import {
  useAnimatedRef,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import {useLingui} from '@lingui/react/macro'

import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {AppsForYou} from '#/screens/Atmosphere/AppsTab/AppsForYou'
import {sortByKnownFollowers} from '#/screens/Atmosphere/AppsTab/sortApps'
import {
  type AtmosphereApp,
  useAtmosphereAppsQuery,
  useAtmosphereFeaturedAppsQuery,
} from '#/screens/Atmosphere/AppsTab/useAtmosphereAppsQuery'
import {useLoadMetrics} from '#/screens/Atmosphere/metrics/useLoadMetrics'
import {TabPills} from '#/screens/Notifications/components/TabPills'
import {atoms as a, useTheme} from '#/alf'
import {AppListCard} from '#/components/atmosphere/apps/AppListCard'
import {useAtmosphereAppCategories} from '#/components/atmosphere/apps/categories'
import {getAppMetric} from '#/components/atmosphere/apps/utils'
import {useAtmosphereMetricContext} from '#/components/atmosphere/metrics/context'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {IS_WEB} from '#/env'

/**
 * The apps in a category tab. For you (`all`) gets the whole catalog and
 * shows curated sections from it, so it doesn't list every app. Category is
 * required in the CMS, so every app has one, but only known categories get a
 * pill.
 */
function filterByCategory(apps: AtmosphereApp[], key: string) {
  return key === 'all' ? apps : apps.filter(app => app.category === key)
}

export function AtmosphereAppsTab({
  ref,
}: {
  ref?: React.Ref<{scrollToTopAndRefresh: () => void}>
}) {
  const t = useTheme()
  const scrollRef = useAnimatedRef<Animated.ScrollView>()
  const {t: l} = useLingui()
  const {data, isError, isPending, refetch} = useAtmosphereAppsQuery()
  const {refetch: refetchFeatured} = useAtmosphereFeaturedAppsQuery()
  const [selectedKey, setSelectedKey] = useState('all')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const dragProgress = useSharedValue(0)
  const metrics = useLoadMetrics({
    hasData: !!data,
    isError,
    itemCount: data?.length ?? 0,
  })

  const categoryDefinitions = [
    // Keeps its `all` key, which metrics log as the category.
    {key: 'all', label: l`For you`},
    ...useAtmosphereAppCategories(),
  ]
  // Only show categories with at least one app. For you is always shown.
  const categories = categoryDefinitions.filter(
    ({key}) => key === 'all' || data?.some(app => app.category === key),
  )
  const selectedIndex = categories.findIndex(({key}) => key === selectedKey)

  /*
   * Keeps the indicator on the selected pill, including when a refresh
   * removes categories before it, and returns to For you if the selected
   * category itself disappears.
   */
  useEffect(() => {
    dragProgress.set(withTiming(Math.max(0, selectedIndex)))
    if (selectedIndex === -1) setSelectedKey('all')
  }, [selectedIndex, dragProgress])

  /** For you's featured section has its own query, so refresh it too. */
  function refetchAll() {
    return Promise.all([refetch(), refetchFeatured()])
  }

  async function onRefresh() {
    metrics.logRefresh()
    setIsRefreshing(true)
    try {
      await refetchAll()
    } finally {
      setIsRefreshing(false)
    }
  }

  useImperativeHandle(ref, () => ({
    scrollToTopAndRefresh() {
      // The window scrolls on web, not the tab's scroll view.
      if (IS_WEB) {
        window.scrollTo({top: 0})
      } else {
        scrollRef.current?.scrollTo({y: 0, animated: true})
      }
      metrics.logRefresh()
      void refetchAll()
    },
  }))

  const refreshControl = (
    <RefreshControl
      refreshing={isRefreshing}
      onRefresh={onRefresh}
      tintColor={t.atoms.text.color}
      titleColor={t.atoms.text.color}
    />
  )

  const errorMessage = (
    <ErrorMessage
      message={l`Could not load Atmosphere content. Please try again.`}
      onPressTryAgain={() => {
        void refetch()
      }}
    />
  )

  if (!data) {
    return (
      <Layout.Content
        ref={scrollRef}
        testID="atmosphereAppsTab"
        alwaysBounceVertical
        refreshControl={refreshControl}
        contentContainerStyle={[a.pb_xl]}>
        {isPending ? (
          <View
            testID="atmosphereAppsTabLoading"
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={l`Loading Atmosphere content`}
            accessibilityHint=""
            style={[a.align_center, a.justify_center, a.py_5xl]}>
            <Loader size="xl" />
          </View>
        ) : isError ? (
          errorMessage
        ) : undefined}
      </Layout.Content>
    )
  }

  const activeKey = selectedIndex === -1 ? 'all' : selectedKey
  const apps = filterByCategory(data, activeKey)

  return (
    <Layout.Content
      ref={scrollRef}
      testID="atmosphereAppsTab"
      alwaysBounceVertical
      refreshControl={refreshControl}
      contentContainerStyle={[a.pb_xl]}>
      <View style={[a.gap_lg, a.pt_lg]}>
        {isError ? <View style={[a.px_lg]}>{errorMessage}</View> : undefined}
        <TabPills
          tabs={categories}
          selectedTab={activeKey}
          dragProgress={dragProgress}
          onSelectTab={key => {
            if (key === activeKey) return
            if (metricContext) {
              ax.metric('atmosphere:appsTab:categorySelected', {
                ...metricContext,
                category: key,
                previousCategory: activeKey,
                resultCount: filterByCategory(data, key).length,
              })
            }
            setSelectedKey(key)
          }}
          getAccessibilityHint={tab => l`Shows ${tab.label} apps`}
        />
        {activeKey === 'all' && apps.length ? (
          <AppsForYou apps={apps} />
        ) : (
          <View>
            {apps.length ? (
              sortByKnownFollowers(apps).map((app, index) => (
                <AppListCard
                  key={app.id}
                  app={app}
                  metric={getAppMetric({
                    app,
                    position: index,
                    selectedCategory: activeKey,
                  })}
                />
              ))
            ) : (
              <Text
                style={[
                  a.text_center,
                  a.leading_snug,
                  a.py_xl,
                  t.atoms.text_contrast_medium,
                ]}>
                {l`No apps in this category yet.`}
              </Text>
            )}
          </View>
        )}
      </View>
    </Layout.Content>
  )
}
