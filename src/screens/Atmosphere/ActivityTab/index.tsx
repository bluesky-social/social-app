import {useImperativeHandle, useRef, useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {cleanError} from '#/lib/strings/errors'
import {truncateAndInvalidate} from '#/state/queries/util'
import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {List, type ListMethods} from '#/view/com/util/List'
import {LoadLatestBtn} from '#/view/com/util/load-latest/LoadLatestBtn'
import {ActivityContentCard} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentCard'
import {ActivityContentHider} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentHider'
import {ActivityRow} from '#/screens/Atmosphere/ActivityTab/components/ActivityRow'
import {FeaturedAppsInterstitial} from '#/screens/Atmosphere/ActivityTab/components/FeaturedAppsInterstitial'
import {FeedHint} from '#/screens/Atmosphere/ActivityTab/components/FeedHint'
import {LiveNowRow} from '#/screens/Atmosphere/ActivityTab/components/LiveNowRow'
import {RecommendedEyebrow} from '#/screens/Atmosphere/ActivityTab/components/RecommendedEyebrow'
import {RecommendedPublicationsInterstitial} from '#/screens/Atmosphere/ActivityTab/components/RecommendedPublicationsInterstitial'
import {SectionHeader} from '#/screens/Atmosphere/ActivityTab/components/SectionHeader'
import {HEADER_GAP} from '#/screens/Atmosphere/ActivityTab/const'
import {getActivityImpressions} from '#/screens/Atmosphere/ActivityTab/data/metrics'
import {
  type ActivityFeedRow,
  type RecommendedItem,
} from '#/screens/Atmosphere/ActivityTab/data/mix'
import {
  useActivityFeedQuery,
  useActivityFeedQueryRoot,
} from '#/screens/Atmosphere/ActivityTab/data/useActivityFeedQuery'
import {useRecommendationFeedback} from '#/screens/Atmosphere/ActivityTab/data/useRecommendationFeedback'
import {useLoadMetrics} from '#/screens/Atmosphere/metrics/useLoadMetrics'
import {atoms as a, useTheme} from '#/alf'
import {
  type AtmosphereFeedback,
  AtmosphereFeedbackProvider,
} from '#/components/atmosphere/feedFeedback'
import {getContentMetricContextProps} from '#/components/atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  type SeenCarousel,
  useLogContentImpression,
  useLogInterstitialSeen,
  useSeenCarousels,
} from '#/components/atmosphere/metrics/context'
import {ListFooter} from '#/components/Lists'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'

/**
 * The viewer's activity in time order, with recommended activity mixed in and
 * then filling the feed once activity runs out.
 */
export function ActivityTab({
  ref,
  onPressSeeMoreApps,
}: {
  ref?: React.Ref<{scrollToTopAndRefresh: () => void}>
  onPressSeeMoreApps?: () => void
}) {
  const {t: l} = useLingui()
  const queryClient = useQueryClient()
  const listRef = useRef<ListMethods>(null)
  const [isScrolledDown, setIsScrolledDown] = useState(false)
  const {
    data,
    error,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useActivityFeedQuery()
  const [isPTRing, setIsPTRing] = useState(false)
  const rows = data?.pages.flat() ?? []
  const feedback = useRecommendationFeedback(data?.recommendations)
  const logImpression = useLogContentImpression(rows, (row, position) => {
    if (row.kind === 'activity') {
      const {row: activity} = row
      if (activity.kind !== 'card') return
      return getActivityImpressions(activity, position)
    }
    if (row.kind === 'recommended') {
      if (row.item.moderation.blur) return
      return getRecommendedMetricContext(row.item, row.eyebrow, position)
    }
  })
  const logInterstitialSeen = useLogInterstitialSeen(rows, row =>
    row.kind === 'interstitial'
      ? {key: row.key, interstitial: row.interstitial.type}
      : undefined,
  )
  const carousels = useSeenCarousels(rows, row =>
    row.kind === 'interstitial' ? row.key : undefined,
  )
  const onItemSeen = useNonReactiveCallback(
    (row: ActivityFeedRow, position: number | undefined) => {
      logImpression(row, position)
      logInterstitialSeen(row, position)
      carousels.onItemSeen(row, position)
      if (row.kind === 'recommended') {
        feedback.onItemSeen(row.item, row.recommendationPosition)
      }
    },
  )
  const metrics = useLoadMetrics({
    hasData: !!data,
    isError,
    itemCount: rows.length,
    pages: data?.pages,
  })

  async function onRefresh() {
    metrics.logRefresh()
    setIsPTRing(true)
    try {
      await refetch()
    } finally {
      setIsPTRing(false)
    }
  }

  /** Back to the first page, refetched, like a feed's "load latest". */
  function scrollToTopAndRefresh() {
    listRef.current?.scrollToOffset({offset: 0, animated: IS_NATIVE})
    metrics.logRefresh()
    void truncateAndInvalidate(queryClient, [useActivityFeedQueryRoot])
  }

  useImperativeHandle(ref, () => ({scrollToTopAndRefresh}))

  async function onEndReached() {
    if (isFetchingNextPage || !hasNextPage || isError) return
    await fetchNextPage()
  }

  if (!data) {
    return isError ? (
      <ErrorMessage
        message={l`Could not load activity. Please try again.`}
        onPressTryAgain={() => {
          void refetch()
        }}
      />
    ) : (
      <View
        testID="activityFeedLoading"
        style={[a.align_center, a.justify_center, a.py_5xl]}>
        <Loader size="xl" />
      </View>
    )
  }

  return (
    <>
      <List
        ref={listRef}
        testID="activityFeedList"
        data={rows}
        keyExtractor={(row: ActivityFeedRow) => row.key}
        renderItem={({item, index}: {item: ActivityFeedRow; index: number}) => (
          <ActivityFeedItem
            row={item}
            position={index}
            previous={rows[index - 1]}
            seenCarousel={carousels.seen.get(item.key)}
            onPressSeeMoreApps={onPressSeeMoreApps}
            feedback={
              item.kind === 'recommended'
                ? feedback.forItem(item.item)
                : undefined
            }
          />
        )}
        // Rerenders interstitials when their slot is seen.
        extraData={carousels.seen}
        onItemSeen={onItemSeen}
        onScrolledDownChange={setIsScrolledDown}
        refreshing={isPTRing}
        onRefresh={() => void onRefresh()}
        onEndReached={() => void onEndReached()}
        onEndReachedThreshold={4}
        ListHeaderComponent={
          <>
            {/* Without activity, the recommendations header explains instead. */}
            {rows.some(row => row.kind === 'activity') && <FeedHint />}
            <LiveNowRow livestreams={data.livestreams} />
          </>
        }
        ListEmptyComponent={<EmptyState />}
        ListFooterComponent={
          <ListFooter
            isFetchingNextPage={isFetchingNextPage}
            hasNextPage={hasNextPage}
            error={isError ? cleanError(error) : undefined}
            onRetry={() => fetchNextPage()}
          />
        }
        sideBorders={false}
        // The default of 21 keeps about 10 screens of heavy cards mounted each way.
        windowSize={9}
      />
      {isScrolledDown && (
        <LoadLatestBtn
          onPress={scrollToTopAndRefresh}
          label={l`Scroll to top and refresh`}
          showIndicator={false}
        />
      )}
    </>
  )
}

function ActivityFeedItem({
  row,
  position,
  previous,
  feedback,
  seenCarousel,
  onPressSeeMoreApps,
}: {
  row: ActivityFeedRow
  /** 0-based, in the list. */
  position: number
  /** The row above, if any. */
  previous: ActivityFeedRow | undefined
  feedback: AtmosphereFeedback | undefined
  /** Set once an interstitial's slot is seen, so it logs its cards. */
  seenCarousel: SeenCarousel | undefined
  onPressSeeMoreApps?: () => void
}) {
  const headerDivider = !!previous

  switch (row.kind) {
    case 'activity':
      return <ActivityRow row={row.row} position={position} divider={false} />
    case 'recommended':
      return (
        <RecommendedRow
          item={row.item}
          eyebrow={row.eyebrow}
          position={position}
          feedback={feedback}
        />
      )
    case 'recommendedHeader':
      return (
        <RecommendedHeader caughtUp={row.caughtUp} divider={headerDivider} />
      )
    case 'interstitial':
      switch (row.interstitial.type) {
        case 'featuredApps':
          return (
            <FeaturedAppsInterstitial
              seenCarousel={seenCarousel}
              onPressSeeMore={onPressSeeMoreApps}
            />
          )
        case 'recommendedPublications':
          return (
            <RecommendedPublicationsInterstitial seenCarousel={seenCarousel} />
          )
      }
  }
}

/**
 * A recommendation's metric context, marked with where it sits and the source
 * that picked it. `eyebrow` is set on recommendations mixed into activity.
 */
function getRecommendedMetricContext(
  {content, feedContext}: RecommendedItem,
  eyebrow: boolean,
  position: number,
) {
  return getContentMetricContextProps(content.type, content.view, {
    position,
    recommendationPlacement: eyebrow ? 'mixed' : 'tail',
    recommendationSource: feedContext?.split(':')[0] || undefined,
  })
}

function RecommendedRow({
  item,
  eyebrow,
  position,
  feedback,
}: {
  item: RecommendedItem
  eyebrow: boolean
  position: number
  feedback: AtmosphereFeedback | undefined
}) {
  const {content, moderation, feedContext} = item
  return (
    <View
      testID="activityFeedRecommendedRow"
      style={[a.px_lg, a.py_md, {gap: HEADER_GAP}]}>
      {eyebrow && (
        <RecommendedEyebrow
          contentType={content.type}
          feedContext={feedContext}
        />
      )}
      <ActivityContentHider moderation={moderation}>
        <AtmosphereContentItem
          item={getRecommendedMetricContext(item, eyebrow, position)}>
          <AtmosphereFeedbackProvider value={feedback}>
            <ActivityContentCard content={content} enableAuthorBylineFallback />
          </AtmosphereFeedbackProvider>
        </AtmosphereContentItem>
      </ActivityContentHider>
    </View>
  )
}

/** Where activity ends and the remaining recommendations begin. */
function RecommendedHeader({
  caughtUp,
  divider,
}: {
  /** Whether there was activity above, so the viewer is caught up. */
  caughtUp: boolean
  divider: boolean
}) {
  const {t: l} = useLingui()

  return (
    <SectionHeader
      testID="activityFeedRecommendedHeader"
      title={l`Recommended for you`}
      subtitle={caughtUp ? l`You’re all caught up` : undefined}
      description={l({
        message:
          'This feed is built from who you follow. Follow more to see their content here.',
        comment:
          'Under the “Recommended for you” heading in the Activity feed, which follows the viewer’s activity.',
      })}
      divider={divider}
    />
  )
}

function EmptyState() {
  const t = useTheme()
  return (
    <View
      testID="activityFeedEmpty"
      style={[a.align_center, a.px_xl, a.py_5xl]}>
      <Text style={[a.text_md, a.text_center, t.atoms.text_contrast_medium]}>
        <Trans>Nothing here yet. Check back soon.</Trans>
      </Text>
    </View>
  )
}
