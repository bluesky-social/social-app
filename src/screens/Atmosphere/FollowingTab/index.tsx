import {useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {cleanError} from '#/lib/strings/errors'
import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {List} from '#/view/com/util/List'
import {ActivityRow} from '#/screens/Atmosphere/activity/components/ActivityRow'
import {type ActivityRow as ActivityRowData} from '#/screens/Atmosphere/activity/rows'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {useLogContentImpression} from '#/screens/Atmosphere/metrics/context'
import {useLoadMetrics} from '#/screens/Atmosphere/metrics/useLoadMetrics'
import {atoms as a, useTheme} from '#/alf'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {GalleryViewerScope} from '#/components/atmosphere/GalleryViewer/scope'
import {ListFooter} from '#/components/Lists'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import {LiveNowRow} from './LiveNowRow'
import {useFollowingFeedQuery} from './useFollowingFeedQuery'

/**
 * How many items an actor group lists below its card. Mirrors
 * `MAX_LIST_ITEMS` in `ActivityGroupList`.
 */
const GROUP_LIST_ITEMS = 2

/** Activity from people you follow, in time order. */
export function FollowingTab() {
  const {t: l} = useLingui()
  const {
    data,
    error,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useFollowingFeedQuery()
  const [isPTRing, setIsPTRing] = useState(false)
  const rows = data?.pages.flat() ?? []
  const logImpression = useLogContentImpression(rows, (row, position) => {
    if (row.kind !== 'card' || row.moderation.blur) return
    return getContentMetricContextProps(row.content.type, row.content.view, {
      position,
      activityReferrerCollection: row.collection,
      activityReferrerGrouping: row.grouping,
    })
  })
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
        testID="followingFeedLoading"
        style={[a.align_center, a.justify_center, a.py_5xl]}>
        <Loader size="xl" />
      </View>
    )
  }

  return (
    <GalleryViewerScope galleries={getGalleries(rows)}>
      <List
        testID="followingFeedList"
        data={rows}
        keyExtractor={(row: ActivityRowData) => row.key}
        renderItem={({item, index}: {item: ActivityRowData; index: number}) => (
          <ActivityRow row={item} position={index} divider={false} />
        )}
        onItemSeen={logImpression}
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
            showEndMessage={rows.length > 0}
            renderEndMessage={() => <CaughtUp />}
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
 * gallery, then those listed below it in an actor group. Blurred ones are left
 * out, so the viewer never shows them past their blur.
 */
function getGalleries(rows: ActivityRowData[]) {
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
    if (row.kind !== 'card') continue
    add(row.content, row.moderation.blur)
    // The first group item is the card itself.
    for (const item of row.groupItems?.slice(1, 1 + GROUP_LIST_ITEMS) ?? []) {
      add(item.content, item.moderation.blur)
    }
  }
  return galleries
}

function CaughtUp() {
  const t = useTheme()
  return (
    <Text
      testID="followingFeedCaughtUp"
      style={[a.text_sm, t.atoms.text_contrast_medium]}>
      <Trans>You’re all caught up</Trans>
    </Text>
  )
}

function EmptyState() {
  const t = useTheme()
  return (
    <View
      testID="followingFeedEmpty"
      style={[a.align_center, a.px_xl, a.py_5xl]}>
      <Text style={[a.text_md, a.text_center, t.atoms.text_contrast_medium]}>
        <Trans>Nothing here yet. Check back soon.</Trans>
      </Text>
    </View>
  )
}
