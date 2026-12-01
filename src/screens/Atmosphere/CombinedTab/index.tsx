import {useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {cleanError} from '#/lib/strings/errors'
import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {List} from '#/view/com/util/List'
import {ActivityContentHider} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentHider'
import {
  ActivityContentCard,
  ActivityRow,
} from '#/screens/Atmosphere/ActivityTab/components/ActivityRow'
import {
  type AtmosphereFeedback,
  AtmosphereFeedbackProvider,
  useForYouFeedback,
} from '#/screens/Atmosphere/feedback'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useLogContentImpression,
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
import {FeaturedAppsInterstitial} from './FeaturedAppsInterstitial'
import {LiveNowRow} from './LiveNowRow'
import {type CombinedDateBucket, type CombinedRow, type ForYouItem} from './mix'
import {RecommendedEyebrow} from './RecommendedEyebrow'
import {RecommendedPhotosInterstitial} from './RecommendedPhotosInterstitial'
import {RecommendedPublicationsInterstitial} from './RecommendedPublicationsInterstitial'
import {useCombinedFeedQuery} from './useCombinedFeedQuery'

/**
 * Activity and For You in one feed: the viewer's activity in time order, with
 * recommended activity mixed in and then filling the feed once activity runs
 * out. In development as its own tab.
 */
export function CombinedTab({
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
  } = useCombinedFeedQuery()
  const [isPTRing, setIsPTRing] = useState(false)
  const rows = data?.pages.flat() ?? []
  const feedback = useForYouFeedback(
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
      const {content, moderation} = row.item
      if (moderation.blur) return
      return getContentMetricContextProps(content.type, content.view, {
        position,
      })
    }
  })
  const onItemSeen = useNonReactiveCallback(
    (row: CombinedRow, position: number | undefined) => {
      logImpression(row, position)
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
        testID="combinedLoading"
        style={[a.align_center, a.justify_center, a.py_5xl]}>
        <Loader size="xl" />
      </View>
    )
  }

  return (
    <List
      testID="combinedList"
      data={rows}
      keyExtractor={(row: CombinedRow) => row.key}
      renderItem={({item, index}: {item: CombinedRow; index: number}) => (
        <CombinedFeedRow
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

function CombinedFeedRow({
  row,
  position,
  previous,
  feedback,
  onPressSeeMoreApps,
}: {
  row: CombinedRow
  /** 0-based, in the list. */
  position: number
  /** The row above, if any. */
  previous: CombinedRow | undefined
  feedback: AtmosphereFeedback | undefined
  onPressSeeMoreApps?: () => void
}) {
  /*
   * A header separates itself from the row above, unless that row is a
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
    case 'dateHeader':
      return <DateHeader bucket={row.bucket} divider={headerDivider} />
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

function RecommendedRow({
  item: {content, moderation, feedContext},
  eyebrow,
  position,
  feedback,
}: {
  item: ForYouItem
  eyebrow: boolean
  position: number
  feedback: AtmosphereFeedback | undefined
}) {
  const t = useTheme()
  return (
    <View
      testID="combinedRecommendedRow"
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
          item={getContentMetricContextProps(content.type, content.view, {
            position,
          })}>
          <AtmosphereFeedbackProvider value={feedback}>
            <ActivityContentCard content={content} />
          </AtmosphereFeedbackProvider>
        </AtmosphereContentItem>
      </ActivityContentHider>
    </View>
  )
}

function DateHeader({
  bucket,
  divider,
}: {
  bucket: CombinedDateBucket
  divider: boolean
}) {
  const {t: l} = useLingui()
  const titles: Record<CombinedDateBucket, string> = {
    today: l({message: 'Today', context: 'Feed section header'}),
    yesterday: l({message: 'Yesterday', context: 'Feed section header'}),
    pastWeek: l({
      message: 'Past week',
      comment: 'Feed section header for activity from 2 to 6 days ago',
      context: 'Feed section header',
    }),
    earlier: l({
      message: 'Earlier',
      comment: 'Feed section header for activity from over a week ago',
      context: 'Feed section header',
    }),
  }
  return (
    <SectionHeader
      testID="combinedDateHeader"
      title={titles[bucket]}
      divider={divider}
    />
  )
}

/** Where activity ends and the remaining recommendations begin. */
function RecommendedHeader({
  caughtUp,
  divider,
}: {
  caughtUp: boolean
  divider: boolean
}) {
  const {t: l} = useLingui()
  return (
    <SectionHeader
      testID="combinedRecommendedHeader"
      title={l`Recommended for you`}
      subtitle={caughtUp ? l`You’re all caught up` : undefined}
      divider={divider}
    />
  )
}

/**
 * Titles the rows below it, which bring their own dividers, over the
 * Atmosphere's glow and dots.
 */
function SectionHeader({
  title,
  subtitle,
  divider,
  testID,
}: {
  title: string
  /** Above the title, in smaller text. */
  subtitle?: string
  /**
   * Whether to separate it from the row above with a border. Not needed for
   * the first row, or below a row with its own border.
   */
  divider: boolean
  testID?: string
}) {
  const t = useTheme()
  return (
    <View
      testID={testID}
      style={[
        a.gap_2xs,
        a.px_lg,
        a.pb_xs,
        divider
          ? [a.mt_md, a.pt_4xl, a.border_t, t.atoms.border_contrast_low]
          : a.pt_2xl,
      ]}>
      <AtmosphereGlowBackground />
      {subtitle && (
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          {subtitle}
        </Text>
      )}
      <Text role="heading" style={[a.text_xl, a.font_bold, t.atoms.text]}>
        {title}
      </Text>
    </View>
  )
}

function EmptyState() {
  const t = useTheme()
  return (
    <View testID="combinedEmpty" style={[a.align_center, a.px_xl, a.py_5xl]}>
      <Text style={[a.text_md, a.text_center, t.atoms.text_contrast_medium]}>
        <Trans>Nothing here yet. Check back soon.</Trans>
      </Text>
    </View>
  )
}
