import {useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {cleanError} from '#/lib/strings/errors'
import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {List} from '#/view/com/util/List'
import {ActivityContentHider} from '#/screens/Atmosphere/activity/components/ActivityContentHider'
import {ActivityContentCard} from '#/screens/Atmosphere/activity/components/ActivityRow'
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
import {GalleryViewerScope} from '#/components/atmosphere/GalleryViewer/scope'
import {ListFooter} from '#/components/Lists'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import {FeaturedAppsInterstitial} from './interstitials/FeaturedAppsInterstitial'
import {RecommendedPublicationsInterstitial} from './interstitials/RecommendedPublicationsInterstitial'
import {type DiscoverFeedRow, type RecommendedItem} from './mix'
import {RecommendedEyebrow} from './RecommendedEyebrow'
import {useDiscoverFeedQuery} from './useDiscoverFeedQuery'
import {useRecommendationFeedback} from './useRecommendationFeedback'

/** Recommended content from across the Atmosphere. */
export function DiscoverTab({
  onPressSeeMoreApps,
}: {
  /** Called when an interstitial's "View all apps" is pressed. */
  onPressSeeMoreApps?: () => void
}) {
  const {t: l} = useLingui()
  const {data, error, isError, refetch} = useDiscoverFeedQuery()
  const [isPTRing, setIsPTRing] = useState(false)
  const rows = data?.rows ?? []
  const feedback = useRecommendationFeedback(data?.recommendations)
  const logImpression = useLogContentImpression(rows, (row, position) => {
    if (row.kind !== 'recommended' || row.item.moderation.blur) return
    return getRecommendedMetricContext(row.item, position)
  })
  const logInterstitialSeen = useLogInterstitialSeen(rows, row =>
    row.kind === 'interstitial'
      ? {key: row.key, interstitial: row.interstitial.type}
      : undefined,
  )
  const onItemSeen = useNonReactiveCallback(
    (row: DiscoverFeedRow, position: number | undefined) => {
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

  if (!data) {
    return isError ? (
      <ErrorMessage
        message={l`Could not load recommendations. Please try again.`}
        onPressTryAgain={() => {
          void refetch()
        }}
      />
    ) : (
      <View
        testID="discoverFeedLoading"
        style={[a.align_center, a.justify_center, a.py_5xl]}>
        <Loader size="xl" />
      </View>
    )
  }

  return (
    <GalleryViewerScope galleries={getGalleries(rows)}>
      <List
        testID="discoverFeedList"
        data={rows}
        keyExtractor={(row: DiscoverFeedRow) => row.key}
        renderItem={({item, index}: {item: DiscoverFeedRow; index: number}) => (
          <DiscoverFeedItem
            row={item}
            position={index}
            startsRun={rows[index - 1]?.kind !== 'recommended'}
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
        ListEmptyComponent={<EmptyState />}
        ListFooterComponent={
          <ListFooter
            hasNextPage={false}
            // A refresh that failed after an earlier load.
            error={isError ? cleanError(error) : undefined}
            onRetry={() => refetch()}
          />
        }
        sideBorders={false}
        // The default of 21 keeps about 10 screens of heavy cards mounted each way.
        windowSize={9}
      />
    </GalleryViewerScope>
  )
}

/**
 * The galleries the viewer pages through, in feed order. Blurred ones are left
 * out so the viewer can't show them past their blur.
 */
function getGalleries(rows: DiscoverFeedRow[]) {
  const galleries: app.bsky.embed.external.ViewGallery[] = []
  for (const row of rows) {
    if (
      row.kind === 'recommended' &&
      row.item.content.type === 'gallery' &&
      !row.item.moderation.blur
    ) {
      galleries.push(row.item.content.view)
    }
  }
  return galleries
}

function DiscoverFeedItem({
  row,
  position,
  startsRun,
  feedback,
  onPressSeeMoreApps,
}: {
  row: DiscoverFeedRow
  /** 0-based, in the list. */
  position: number
  /** Whether the row before this one is something other than a recommendation. */
  startsRun: boolean
  feedback: AtmosphereFeedback | undefined
  onPressSeeMoreApps?: () => void
}) {
  switch (row.kind) {
    case 'recommended':
      return (
        <RecommendedRow
          item={row.item}
          position={position}
          showEyebrow={startsRun}
          feedback={feedback}
        />
      )
    case 'interstitial':
      switch (row.interstitial.type) {
        case 'featuredApps':
          return (
            <FeaturedAppsInterstitial onPressSeeMore={onPressSeeMoreApps} />
          )
        case 'recommendedPublications':
          return <RecommendedPublicationsInterstitial />
      }
  }
}

/**
 * A recommendation's metric context, marked with where it sits and the source
 * that picked it.
 */
function getRecommendedMetricContext(
  {content, feedContext}: RecommendedItem,
  position: number,
) {
  return getContentMetricContextProps(content.type, content.view, {
    position,
    recommendationPlacement: 'discover',
    recommendationSource: feedContext?.split(':')[0] || undefined,
  })
}

function RecommendedRow({
  item,
  position,
  showEyebrow,
  feedback,
}: {
  item: RecommendedItem
  position: number
  /**
   * Every row here is a recommendation, so only the first of a run says so.
   * Repeating it on each card costs height and says nothing new.
   */
  showEyebrow: boolean
  feedback: AtmosphereFeedback | undefined
}) {
  const {content, moderation} = item
  return (
    <View
      testID="discoverFeedRecommendedRow"
      style={[a.gap_md, a.px_lg, showEyebrow ? a.py_md : a.pb_md]}>
      {showEyebrow && <RecommendedEyebrow />}
      <ActivityContentHider moderation={moderation}>
        <AtmosphereContentItem
          item={getRecommendedMetricContext(item, position)}>
          <AtmosphereFeedbackProvider value={feedback}>
            <ActivityContentCard content={content} />
          </AtmosphereFeedbackProvider>
        </AtmosphereContentItem>
      </ActivityContentHider>
    </View>
  )
}

function EmptyState() {
  const t = useTheme()
  return (
    <View
      testID="discoverFeedEmpty"
      style={[a.align_center, a.px_xl, a.py_5xl]}>
      <Text style={[a.text_md, a.text_center, t.atoms.text_contrast_medium]}>
        <Trans>Nothing here yet. Check back soon.</Trans>
      </Text>
    </View>
  )
}
