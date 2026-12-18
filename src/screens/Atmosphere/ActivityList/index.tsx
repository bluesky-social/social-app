import {useState} from 'react'
import {View} from 'react-native'
import {type AtUriString} from '@atproto/syntax'
import {Trans, useLingui} from '@lingui/react/macro'
import {useIsFocused} from '@react-navigation/native'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {useAppState} from '#/lib/appState'
import {type CommonNavigatorParams} from '#/lib/routes/types'
import {cleanError} from '#/lib/strings/errors'
import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {List} from '#/view/com/util/List'
import {NotFoundScreen} from '#/view/screens/NotFound'
import {ActivityContentCard} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentCard'
import {ActivityContentHider} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentHider'
import {ActivityWarning} from '#/screens/Atmosphere/ActivityTab/components/ActivityRow'
import {parseActivityListUris} from '#/screens/Atmosphere/ActivityTab/data/links'
import {useLoadMetrics} from '#/screens/Atmosphere/metrics/useLoadMetrics'
import {atoms as a} from '#/alf'
import {getContentMetricContextProps} from '#/components/atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  AtmosphereMetricsScope,
  useLogContentImpression,
} from '#/components/atmosphere/metrics/context'
import * as Layout from '#/components/Layout'
import {ListFooter} from '#/components/Lists'
import {Loader} from '#/components/Loader'
import {useAnalytics} from '#/analytics'
import {
  type ActivityListItem as Item,
  useActivityListQuery,
} from './useActivityListQuery'

/** What every activity in an actor group targets, as cards. */
export function AtmosphereActivityListScreen({
  route: {
    params: {uris},
  },
}: NativeStackScreenProps<CommonNavigatorParams, 'AtmosphereActivityList'>) {
  const ax = useAnalytics()

  if (!ax.features.enabled(ax.features.AtmosphereScreenEnable)) {
    return <NotFoundScreen />
  }

  return (
    <Layout.Screen testID="atmosphereActivityListScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Activity</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>
      <ActivityList uris={parseActivityListUris(uris)} />
    </Layout.Screen>
  )
}

function ActivityList({uris}: {uris: AtUriString[]}) {
  const isFocused = useIsFocused()
  const appState = useAppState()
  return (
    <AtmosphereMetricsScope
      surface="activityList"
      isActive={isFocused && appState !== 'background'}>
      <ActivityListContent uris={uris} />
    </AtmosphereMetricsScope>
  )
}

function ActivityListContent({uris}: {uris: AtUriString[]}) {
  const {t: l} = useLingui()
  const {
    data,
    error,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useActivityListQuery(uris)
  const [isPTRing, setIsPTRing] = useState(false)
  const items = data?.pages.flat() ?? []
  const onItemSeen = useLogContentImpression(items, (item, position) => {
    if (!item.content || item.moderation.blur) return
    return getContentMetricContextProps(item.content.type, item.content.view, {
      position,
    })
  })
  const metrics = useLoadMetrics({
    hasData: !!data,
    isError,
    itemCount: items.length,
    pages: data?.pages,
  })

  async function onRefresh() {
    metrics.logRefresh()
    setIsPTRing(true)
    await refetch()
    setIsPTRing(false)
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
      <View style={[a.align_center, a.justify_center, a.py_5xl]}>
        <Loader size="xl" />
      </View>
    )
  }

  return (
    <List
      testID="atmosphereActivityList"
      data={items}
      keyExtractor={(item: Item, index: number) => `${item.uri}:${index}`}
      renderItem={({item, index}: {item: Item; index: number}) => (
        <ActivityListItem item={item} position={index} />
      )}
      onItemSeen={onItemSeen}
      refreshing={isPTRing}
      onRefresh={() => void onRefresh()}
      onEndReached={() => void onEndReached()}
      onEndReachedThreshold={4}
      ListFooterComponent={
        <ListFooter
          style={a.border_t_0}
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

function ActivityListItem({item, position}: {item: Item; position: number}) {
  return (
    <View style={[a.px_lg, a.py_sm, position === 0 && a.pt_lg]}>
      {item.content ? (
        <ActivityContentHider moderation={item.moderation}>
          <AtmosphereContentItem
            item={getContentMetricContextProps(
              item.content.type,
              item.content.view,
              {position},
            )}>
            <ActivityContentCard content={item.content} />
          </AtmosphereContentItem>
        </ActivityContentHider>
      ) : (
        <ActivityWarning />
      )}
    </View>
  )
}
