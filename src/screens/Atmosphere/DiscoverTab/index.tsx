import {useState} from 'react'
import {View} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {List} from '#/view/com/util/List'
import {ActivityContentHider} from '#/screens/Atmosphere/ActivityTab/components/ActivityContentHider'
import {ActivityHeader} from '#/screens/Atmosphere/ActivityTab/components/ActivityHeader'
import {ActivityContentCard} from '#/screens/Atmosphere/ActivityTab/components/ActivityRow'
import {
  type ActivityCardRow,
  type ActivityContent,
} from '#/screens/Atmosphere/ActivityTab/rows'
import {AtmosphereNux} from '#/screens/Atmosphere/components/AtmosphereNux'
import {getAssociatedProfile} from '#/screens/Atmosphere/data/exploreData'
import {
  type AtmosphereFeedback,
  AtmosphereFeedbackProvider,
  useDiscoverFeedback,
} from '#/screens/Atmosphere/feedback'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useLogContentImpression,
} from '#/screens/Atmosphere/metrics/context'
import {useLoadMetrics} from '#/screens/Atmosphere/metrics/useLoadMetrics'
import {atoms as a, useTheme} from '#/alf'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {site, social} from '#/lexicons'
import {
  type DiscoverItem,
  useAtmosphereRecommendedActivityQuery,
} from './useAtmosphereRecommendedActivityQuery'

export function AtmosphereDiscoverTab() {
  const {t: l} = useLingui()
  const {data, isError, refetch} = useAtmosphereRecommendedActivityQuery()
  const [isRefreshing, setIsRefreshing] = useState(false)
  const feedback = useDiscoverFeedback(data)
  const logImpression = useLogContentImpression(
    data?.items ?? [],
    (item, position) => {
      if (item.moderation.blur) return
      return getContentMetricContextProps(
        item.content.type,
        item.content.view,
        {position},
      )
    },
  )
  const onItemSeen = useNonReactiveCallback(
    (item: DiscoverItem, position: number | undefined) => {
      logImpression(item, position)
      feedback.onItemSeen(item, position)
    },
  )
  const metrics = useLoadMetrics({
    hasData: !!data,
    isError,
    itemCount: data?.items.length ?? 0,
  })

  async function onRefresh() {
    metrics.logRefresh()
    setIsRefreshing(true)
    try {
      await refetch()
    } finally {
      setIsRefreshing(false)
    }
  }

  const errorMessage = (
    <ErrorMessage
      message={l`Could not load recommendations. Please try again.`}
      onPressTryAgain={() => {
        void refetch()
      }}
    />
  )

  return (
    <List
      testID="atmosphereDiscoverTab"
      data={data?.items ?? []}
      keyExtractor={(item: DiscoverItem) =>
        `${item.reqId}:${item.content.view.uri}`
      }
      renderItem={({item, index}: {item: DiscoverItem; index: number}) => (
        <DiscoverCard
          item={item}
          position={index}
          feedback={feedback.forItem(item)}
        />
      )}
      onItemSeen={onItemSeen}
      refreshing={isRefreshing}
      onRefresh={() => void onRefresh()}
      ListHeaderComponent={
        <>
          <AtmosphereNux style={a.pt_lg} />
          {data && isError ? errorMessage : undefined}
        </>
      }
      ListEmptyComponent={
        !data ? (
          isError ? (
            errorMessage
          ) : (
            <View
              testID="atmosphereDiscoverLoading"
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={l`Loading recommendations`}
              accessibilityHint=""
              style={[a.align_center, a.justify_center, a.py_5xl]}>
              <Loader size="xl" />
            </View>
          )
        ) : (
          <EmptyState />
        )
      }
      sideBorders={false}
    />
  )
}

function DiscoverCard({
  item: {content, moderation, feedContext},
  position,
  feedback,
}: {
  item: DiscoverItem
  /** 0-based, in the list. */
  position: number
  feedback: AtmosphereFeedback | undefined
}) {
  const t = useTheme()
  /** Infer a creation event; the recommendation response has no activities. */
  let row: ActivityCardRow | undefined
  if (content.type === 'article' || content.type === 'gallery') {
    const actor = getAssociatedProfile(content.view.associatedProfiles)
    if (actor && content.view.createdAt) {
      row = {
        kind: 'card',
        key: content.view.uri,
        collection:
          content.type === 'article'
            ? site.standard.document.$type
            : social.grain.gallery.$type,
        actor,
        indexedAt: content.view.createdAt,
        activityCount: 1,
        grouping: 'single',
        otherActorCount: 0,
        related: [],
        content,
        moderation,
      }
    }
  }

  return (
    <View
      testID="atmosphereDiscoverCard"
      style={[a.gap_md, a.p_lg, a.border_b, t.atoms.border_contrast_low]}>
      <DiscoverReason feedContext={feedContext} content={content} />
      {row ? <ActivityHeader row={row} /> : null}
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

/**
 * Why this item was recommended, from the source name iris sends as
 * `feedContext`.
 */
function DiscoverReason({
  feedContext,
  content,
}: {
  feedContext: string | undefined
  content: ActivityContent
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const moderationOpts = useModerationOpts()
  if (!feedContext) return null

  let reason: string | undefined
  if (feedContext === 'atmosphere_popfriends') {
    /* Names of followed accounts that engaged, when the appview sends them. */
    const likers =
      content.type === 'article' || content.type === 'gallery'
        ? (content.view.viewer?.knownLikers ?? [])
        : []
    const names = moderationOpts
      ? likers
          .map(actor => ({
            actor,
            moderation: moderateProfile(actor, moderationOpts),
          }))
          .filter(({moderation}) => !moderation.ui('profileList').filter)
          .map(({actor, moderation}) =>
            sanitizeDisplayName(
              actor.displayName || sanitizeHandle(actor.handle),
              moderation.ui('displayName'),
            ),
          )
          .filter(Boolean)
          .slice(0, 2)
      : []
    if (names.length >= 2) {
      reason = l`${names[0]} and ${names[1]} engaged with this`
    } else if (names.length === 1) {
      reason = l`${names[0]} engaged with this`
    } else {
      reason = l`People you follow engaged with this`
    }
  } else if (feedContext === 'atmosphere_like_neighbors') {
    reason = l`People with similar taste engaged with this`
  } else if (feedContext.startsWith('standard_site_topics:')) {
    const topic = feedContext.split(':')[2]
    if (topic) reason = l`Popular in ${topic}`
  } else if (feedContext === 'standard_site' || feedContext === 'grain') {
    reason = l`Popular on Atmosphere`
  }
  if (!reason) return null

  return (
    <Text
      testID="atmosphereDiscoverReason"
      emoji
      style={[a.text_sm, a.font_semi_bold, t.atoms.text_contrast_medium]}>
      {reason}
    </Text>
  )
}

function EmptyState() {
  const t = useTheme()
  return (
    <View
      testID="atmosphereDiscoverEmpty"
      style={[a.align_center, a.px_xl, a.py_5xl]}>
      <Text style={[a.text_md, a.text_center, t.atoms.text_contrast_medium]}>
        <Trans>No recommendations right now. Check back soon.</Trans>
      </Text>
    </View>
  )
}
