import {useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {cleanError} from '#/lib/strings/errors'
import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {List} from '#/view/com/util/List'
import {ActivityContentHider} from '#/screens/Atmosphere/activity/components/ActivityContentHider'
import {
  ActivityContentCard,
  ActivityRow,
} from '#/screens/Atmosphere/activity/components/ActivityRow'
import {
  type AtmosphereFeedback,
  AtmosphereFeedbackProvider,
} from '#/screens/Atmosphere/feedback'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useLogContentImpression,
  useLogInterstitialSeen,
} from '#/screens/Atmosphere/metrics/context'
import {useLoadMetrics} from '#/screens/Atmosphere/metrics/useLoadMetrics'
import {atoms as a, useTheme} from '#/alf'
import {
  AtmosphereGlowBackground,
  AtmosphereSideGlowBackground,
} from '#/components/atmosphere/AtmosphereBackground'
import {ListFooter} from '#/components/Lists'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {FeaturedAppsInterstitial} from './interstitials/FeaturedAppsInterstitial'
import {RecommendedPhotosInterstitial} from './interstitials/RecommendedPhotosInterstitial'
import {RecommendedPublicationsInterstitial} from './interstitials/RecommendedPublicationsInterstitial'
import {LiveNowRow} from './LiveNowRow'
import {type ActivityFeedRow, type RecommendedItem} from './mix'
import {RecommendedEyebrow} from './RecommendedEyebrow'
import {useActivityFeedQuery} from './useActivityFeedQuery'
import {useRecommendationFeedback} from './useRecommendationFeedback'

/**
 * The viewer's activity in time order, with recommended activity mixed in and
 * then filling the feed once activity runs out.
 */
export function ActivityTab({
  onPressSeeMoreApps,
}: {
  onPressSeeMoreApps?: () => void
}) {
  const {t: l} = useLingui()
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
  const feedback = useRecommendationFeedback(
    data?.recIdStr
      ? {items: data.recommendedItems, recIdStr: data.recIdStr}
      : undefined,
  )
  const logImpression = useLogContentImpression(rows, (row, position) => {
    if (row.kind === 'activity') {
      const {row: activity} = row
      if (activity.kind !== 'card' || activity.moderation.blur) return
      return getContentMetricContextProps(
        activity.content.type,
        activity.content.view,
        {
          position,
          activityReferrerCollection: activity.collection,
          activityReferrerGrouping: activity.grouping,
        },
      )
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
  const onItemSeen = useNonReactiveCallback(
    (row: ActivityFeedRow, position: number | undefined) => {
      logImpression(row, position)
      logInterstitialSeen(row, position)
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
    <List
      testID="activityFeedList"
      data={rows}
      keyExtractor={(row: ActivityFeedRow) => row.key}
      renderItem={({item, index}: {item: ActivityFeedRow; index: number}) => (
        <ActivityFeedItem
          row={item}
          position={index}
          previous={rows[index - 1]}
          onPressSeeMoreApps={onPressSeeMoreApps}
          feedback={
            item.kind === 'recommended'
              ? feedback.forItem(item.item)
              : undefined
          }
        />
      )}
      onItemSeen={onItemSeen}
      refreshing={isPTRing}
      onRefresh={() => void onRefresh()}
      onEndReached={() => void onEndReached()}
      onEndReachedThreshold={4}
      ListHeaderComponent={<LiveNowRow livestreams={data.livestreams} />}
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
  )
}

function ActivityFeedItem({
  row,
  position,
  previous,
  feedback,
  onPressSeeMoreApps,
}: {
  row: ActivityFeedRow
  /** 0-based, in the list. */
  position: number
  /** The row above, if any. */
  previous: ActivityFeedRow | undefined
  feedback: AtmosphereFeedback | undefined
  onPressSeeMoreApps?: () => void
}) {
  /*
   * The header separates itself from the row above, unless that row is a
   * bordered band (an interstitial or a mixed-in recommendation) already.
   */
  const headerDivider =
    !!previous &&
    previous.kind !== 'interstitial' &&
    !(previous.kind === 'recommended' && previous.eyebrow)

  switch (row.kind) {
    case 'activity':
      return (
        <ActivityRow
          row={row.row}
          position={position}
          divider={false}
          // Matches the gap between rows, which is both rows' padding.
          style={[a.py_md, position === 0 && a.pt_2xl]}
        />
      )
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
            <FeaturedAppsInterstitial onPressSeeMore={onPressSeeMoreApps} />
          )
        case 'recommendedPhotos':
          return <RecommendedPhotosInterstitial />
        case 'recommendedPublications':
          return <RecommendedPublicationsInterstitial />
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
  const t = useTheme()
  return (
    <View
      testID="activityFeedRecommendedRow"
      style={[
        a.gap_md,
        a.px_lg,
        a.py_md,
        // Mixed into activity, so set apart from it.
        eyebrow && [a.py_lg, a.my_sm, a.border_y, t.atoms.border_contrast_low],
      ]}>
      {eyebrow && (
        <>
          <AtmosphereSideGlowBackground />
          <RecommendedEyebrow feedContext={feedContext} />
        </>
      )}
      <ActivityContentHider moderation={moderation}>
        <AtmosphereContentItem
          item={getRecommendedMetricContext(item, eyebrow, position)}>
          <AtmosphereFeedbackProvider value={feedback}>
            <ActivityContentCard content={content} />
          </AtmosphereFeedbackProvider>
        </AtmosphereContentItem>
      </ActivityContentHider>
    </View>
  )
}

/**
 * Where activity ends and the remaining recommendations begin, over the
 * Atmosphere's glow and dots. The rows below bring their own dividers.
 */
function RecommendedHeader({
  caughtUp,
  divider,
}: {
  /** Whether there was activity above, so the viewer is caught up. */
  caughtUp: boolean
  /**
   * Whether to separate it from the row above with a border. Not needed for
   * the first row, or below a row with its own border.
   */
  divider: boolean
}) {
  const t = useTheme()
  return (
    <View
      testID="activityFeedRecommendedHeader"
      style={[
        a.gap_2xs,
        a.px_lg,
        a.pb_xs,
        divider
          ? [a.mt_md, a.pt_4xl, a.border_t, t.atoms.border_contrast_low]
          : a.pt_2xl,
      ]}>
      <AtmosphereGlowBackground />
      {caughtUp && (
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          <Trans>You’re all caught up</Trans>
        </Text>
      )}
      <Text role="heading" style={[a.text_xl, a.font_bold, t.atoms.text]}>
        <Trans>Recommended for you</Trans>
      </Text>
    </View>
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
