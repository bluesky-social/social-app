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
  ActivityContentMenu,
  ActivityRow,
  EDGE_HEADER_STYLE,
  getImagePriority,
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
import {AtmosphereGlowBackground} from '#/components/atmosphere/AtmosphereBackground'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {GalleryViewerScope} from '#/components/atmosphere/GalleryViewer/scope'
import {ListFooter} from '#/components/Lists'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import {useAtmosphereCardLayout} from '#/storage/hooks/atmosphere-card-layout'
import {ActivityFeedSkeleton} from './ActivityFeedSkeleton'
import {FeaturedAppsInterstitial} from './interstitials/FeaturedAppsInterstitial'
import {RecommendedPublicationsInterstitial} from './interstitials/RecommendedPublicationsInterstitial'
import {LiveNowRow} from './LiveNowRow'
import {type ActivityFeedRow, type RecommendedItem} from './mix'
import {RecommendationHeader} from './RecommendationHeader'
import {useActivityFeedQuery} from './useActivityFeedQuery'
import {useRecommendationFeedback} from './useRecommendationFeedback'

/**
 * How many items an actor group lists below its card. Mirrors
 * `MAX_LIST_ITEMS` in `ActivityGroupList`.
 */
const GROUP_LIST_ITEMS = 2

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
  const [cardLayout] = useAtmosphereCardLayout()
  const edgeToEdge = cardLayout === 'edge'
  const [isPTRing, setIsPTRing] = useState(false)
  const rows = data?.pages.flat() ?? []
  const feedback = useRecommendationFeedback(data?.recommendations)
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
      <ActivityFeedSkeleton edgeToEdge={edgeToEdge} />
    )
  }

  return (
    <GalleryViewerScope galleries={getGalleries(rows)}>
      <List
        testID="activityFeedList"
        data={rows}
        keyExtractor={(row: ActivityFeedRow) => row.key}
        // Rows redraw when the card layout changes.
        extraData={cardLayout}
        renderItem={({item, index}: {item: ActivityFeedRow; index: number}) => (
          <ActivityFeedItem
            row={item}
            position={index}
            previous={rows[index - 1]}
            edgeToEdge={edgeToEdge}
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
    </GalleryViewerScope>
  )
}

/**
 * The galleries the viewer can page through, in feed order: each card's own
 * gallery, those listed below it in an actor group, and recommended ones.
 * Blurred ones are left out, so the viewer never shows them past their blur.
 */
function getGalleries(rows: ActivityFeedRow[]) {
  const galleries: app.bsky.embed.external.ViewGallery[] = []
  const seen = new Set<string>()
  function add(content: AtmosphereContent, blur: boolean) {
    if (content.type !== 'gallery' || blur || seen.has(content.view.uri)) {
      return
    }
    seen.add(content.view.uri)
    galleries.push(content.view)
  }
  for (const row of rows) {
    if (row.kind === 'recommended') {
      add(row.item.content, row.item.moderation.blur)
    } else if (row.kind === 'activity' && row.row.kind === 'card') {
      const card = row.row
      add(card.content, card.moderation.blur)
      // The first group item is the card itself.
      for (const item of card.groupItems?.slice(1, 1 + GROUP_LIST_ITEMS) ??
        []) {
        add(item.content, item.moderation.blur)
      }
    }
  }
  return galleries
}

function ActivityFeedItem({
  row,
  position,
  previous,
  edgeToEdge,
  feedback,
  onPressSeeMoreApps,
}: {
  row: ActivityFeedRow
  /** 0-based, in the list. */
  position: number
  /** The row above, if any. */
  previous: ActivityFeedRow | undefined
  edgeToEdge: boolean
  feedback: AtmosphereFeedback | undefined
  onPressSeeMoreApps?: () => void
}) {
  // Interstitials already provide a border separating them from the header.
  const headerDivider = !!previous && previous.kind !== 'interstitial'

  switch (row.kind) {
    case 'activity':
      return (
        <ActivityRow
          row={row.row}
          position={position}
          divider={false}
          edgeToEdge={edgeToEdge}
        />
      )
    case 'recommended':
      return (
        <RecommendedRow
          item={row.item}
          eyebrow={row.eyebrow}
          position={position}
          feedback={feedback}
          edgeToEdge={edgeToEdge}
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
  edgeToEdge,
}: {
  item: RecommendedItem
  /** Mixed into activity, so it says it's a recommendation and why. */
  eyebrow: boolean
  position: number
  feedback: AtmosphereFeedback | undefined
  edgeToEdge: boolean
}) {
  const t = useTheme()
  const {content, moderation, feedContext} = item
  return (
    <AtmosphereContentItem
      item={getRecommendedMetricContext(item, eyebrow, position)}>
      <AtmosphereFeedbackProvider value={feedback}>
        <View
          testID="activityFeedRecommendedRow"
          style={
            edgeToEdge
              ? [a.border_b, t.atoms.border_contrast_low]
              : [a.gap_md, a.px_lg, a.py_md]
          }>
          {eyebrow && (
            <View style={edgeToEdge && EDGE_HEADER_STYLE}>
              <RecommendationHeader
                contentType={content.type}
                feedContext={feedContext}
                menu={<ActivityContentMenu content={content} />}
              />
            </View>
          )}
          <ActivityContentHider moderation={moderation}>
            <ActivityContentCard
              content={content}
              imagePriority={getImagePriority(position)}
              edgeToEdge={edgeToEdge}
              underHeader={eyebrow ? 'recommendation' : undefined}
            />
          </ActivityContentHider>
        </View>
      </AtmosphereFeedbackProvider>
    </AtmosphereContentItem>
  )
}

/**
 * Where activity ends and the remaining recommendations begin, over the
 * Atmosphere's glow and dots.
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
