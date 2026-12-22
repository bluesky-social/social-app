import {useEffect, useImperativeHandle, useMemo, useRef, useState} from 'react'
import {RefreshControl, View} from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import {useLingui} from '@lingui/react/macro'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {useShellLayout} from '#/state/shell/shell-layout'
import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {List, type ListMethods} from '#/view/com/util/List'
import {
  type AppsTabRow,
  FeaturedSection,
  getForYouRows,
  SectionHeader,
} from '#/screens/Atmosphere/AppsTab/AppsForYou'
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
import {
  type SeenCarousel,
  useAtmosphereMetricContext,
  useLogAppImpression,
  useSeenCarousels,
} from '#/components/atmosphere/metrics/context'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {IS_NATIVE, IS_WEB} from '#/env'

/*
 * On web, List only counts rows as seen above the bottom 200px of the
 * viewport, so the footer leaves room for the last rows to scroll up that far.
 */
const WEB_FOOTER_MIN_HEIGHT = 200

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
  const listRef = useRef<ListMethods>(null)
  const {footerHeight} = useShellLayout()
  // Clears the bottom bar, like `Layout.Content` does.
  const footerStyle = useAnimatedStyle(() => ({
    height: IS_WEB
      ? Math.max(footerHeight.get(), WEB_FOOTER_MIN_HEIGHT)
      : footerHeight.get(),
  }))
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
      listRef.current?.scrollToOffset({offset: 0, animated: IS_NATIVE})
      metrics.logRefresh()
      void refetchAll()
    },
  }))

  const activeKey = selectedIndex === -1 ? 'all' : selectedKey
  /*
   * Memoized explicitly: impressions drop List callbacks whose row isn't the
   * current one at that position, so rows must keep their identity across
   * renders. React Compiler skips this component (try/finally), so it can't
   * be relied on here.
   */
  const rows = useMemo((): AppsTabRow[] => {
    const apps = filterByCategory(data ?? [], activeKey)
    return activeKey === 'all' && apps.length
      ? getForYouRows(apps)
      : sortByKnownFollowers(apps).map((app, index) => ({
          kind: 'app',
          key: `category:${activeKey}:${app.id}`,
          app,
          metric: getAppMetric({
            app,
            position: index,
            selectedCategory: activeKey,
          }),
        }))
  }, [data, activeKey])
  const logImpression = useLogAppImpression(rows, row =>
    // Untitled apps render nothing.
    row.kind === 'app' && row.app.title
      ? [{key: row.key, metric: row.metric}]
      : undefined,
  )
  const carousels = useSeenCarousels(rows, row =>
    row.kind === 'featured' ? row.key : undefined,
  )
  const onItemSeen = useNonReactiveCallback(
    (row: AppsTabRow, position: number | undefined) => {
      logImpression(row, position)
      carousels.onItemSeen(row, position)
    },
  )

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

  return (
    <List
      ref={listRef}
      testID="atmosphereAppsTab"
      data={rows}
      keyExtractor={(row: AppsTabRow) => row.key}
      renderItem={({item}: {item: AppsTabRow}) => (
        <AppsTabItem row={item} seenCarousel={carousels.seen.get(item.key)} />
      )}
      // Rerenders the featured row when it's seen.
      extraData={carousels.seen}
      onItemSeen={onItemSeen}
      refreshing={isRefreshing}
      onRefresh={() => void onRefresh()}
      ListHeaderComponent={
        <View style={[a.gap_lg, a.py_lg]}>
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
        </View>
      }
      ListEmptyComponent={
        <Text
          style={[
            a.text_center,
            a.leading_snug,
            a.py_xl,
            t.atoms.text_contrast_medium,
          ]}>
          {l`No apps in this category yet.`}
        </Text>
      }
      ListFooterComponent={<Animated.View style={footerStyle} />}
      contentContainerStyle={[a.pb_xl]}
      sideBorders={false}
    />
  )
}

function AppsTabItem({
  row,
  seenCarousel,
}: {
  row: AppsTabRow
  /** Set once the featured row is seen, so its cards log impressions. */
  seenCarousel: SeenCarousel | undefined
}) {
  switch (row.kind) {
    case 'featured':
      return <FeaturedSection seenCarousel={seenCarousel} />
    case 'sectionHeader':
      return <SectionHeader section={row.section} />
    case 'app':
      return <AppListCard app={row.app} metric={row.metric} rank={row.rank} />
  }
}
