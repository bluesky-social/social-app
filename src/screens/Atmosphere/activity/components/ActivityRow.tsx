import {type StyleProp, View, type ViewStyle} from 'react-native'
import {LinearGradient} from 'expo-linear-gradient'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {makeActivityListLink} from '#/screens/Atmosphere/activity/links'
import {useAtmosphereFeedback} from '#/screens/Atmosphere/feedback'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useAtmosphereMetricContext,
  useLogContentPress,
} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {
  Document,
  type DocumentRecommenders,
} from '#/components/atmosphere/StandardSite/Document'
import {PublicationCard} from '#/components/atmosphere/StandardSite/PublicationCard'
import {ArrowRight_Stroke2_Corner0_Rounded as ArrowRightIcon} from '#/components/icons/Arrow'
import {InlineLinkText} from '#/components/Link'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {site} from '#/lexicons'
import {
  type ActivityCardRow,
  type ActivityRow as ActivityRowModel,
  type ActivityThreadItem,
} from '../rows'
import {ActivityContentHider} from './ActivityContentHider'
import {
  ACTIVITY_AVATAR_SIZE,
  ActivityHeader,
  useActorName,
} from './ActivityHeader'
import {LivestreamCard} from './LivestreamCard'

export function ActivityRow({
  row,
  position,
  divider = true,
  style,
}: {
  row: ActivityRowModel
  /** 0-based, in the list. */
  position: number
  /** Whether to draw a border below the row. */
  divider?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  return (
    <View
      testID={row.kind === 'card' ? 'activityRow' : 'activityWarningRow'}
      style={[
        a.gap_md,
        a.p_lg,
        divider && [a.border_b, t.atoms.border_contrast_low],
        style,
      ]}>
      {row.kind === 'card' ? (
        <ActivityCard row={row} position={position} />
      ) : (
        <ActivityWarning />
      )}
    </View>
  )
}

function ActivityCard({
  row,
  position,
}: {
  row: ActivityCardRow
  position: number
}) {
  if (row.thread) {
    return <ActivityThread row={row} thread={row.thread} position={position} />
  }

  return (
    <>
      <ActivityHeader row={row} />
      <ActivityContentHider moderation={row.moderation}>
        <AtmosphereContentItem
          item={getContentMetricContextProps(
            row.content.type,
            row.content.view,
            {
              position,
              activityReferrerCollection: row.collection,
              activityReferrerGrouping: row.grouping,
            },
          )}>
          <ActivityContentCard
            content={row.content}
            recommenders={row.related.find(
              related =>
                related.collection === site.standard.graph.recommend.$type,
            )}
          />
        </AtmosphereContentItem>
      </ActivityContentHider>
    </>
  )
}

/**
 * An actor group's cards, joined by a line down from the actor's avatar, then
 * a link to the rest of the group when only some of it is hydrated.
 */
function ActivityThread({
  row,
  thread,
  position,
}: {
  row: ActivityCardRow
  thread: ActivityThreadItem[]
  position: number
}) {
  const t = useTheme()
  const shown = new Set(thread.map(item => item.uri))
  const remaining = row.subjectUris?.filter(uri => !shown.has(uri)) ?? []
  const lineColor = t.atoms.bg_contrast_100.backgroundColor

  /*
   * One child, so the row's gap doesn't break the line. Each card brings its
   * own stretch of line, so the last one can fade out alongside the last card
   * when there's nothing more to link to.
   */
  return (
    <View>
      <ActivityHeader row={row} />
      <View>
        {thread.map((item, index) => {
          const isLast = index === thread.length - 1
          return (
            <View key={item.uri} style={[a.flex_row, a.gap_md]}>
              <View style={[a.align_center, {width: ACTIVITY_AVATAR_SIZE}]}>
                {isLast && !remaining.length ? (
                  <LinearGradient
                    testID="activityThreadLineEnd"
                    colors={[lineColor, t.atoms.bg.backgroundColor]}
                    style={[a.flex_1, {width: 2}]}
                  />
                ) : (
                  <View
                    testID="activityThreadLine"
                    style={[a.flex_1, {width: 2, backgroundColor: lineColor}]}
                  />
                )}
              </View>
              {/*
               * Spacing around the cards is padding in here, not gaps, so the
               * line beside it stretches through to the header and footer.
               */}
              <View
                style={[
                  a.flex_1,
                  index === 0 && a.pt_md,
                  (!isLast || remaining.length > 0) && a.pb_md,
                ]}>
                <ActivityContentHider moderation={item.moderation}>
                  <AtmosphereContentItem
                    item={getContentMetricContextProps(
                      item.content.type,
                      item.content.view,
                      {
                        position,
                        activityReferrerCollection: row.collection,
                        activityReferrerGrouping: row.grouping,
                      },
                    )}>
                    <ActivityContentCard content={item.content} compact />
                  </AtmosphereContentItem>
                </ActivityContentHider>
              </View>
            </View>
          )
        })}
      </View>
      {remaining.length > 0 && (
        <ActivityThreadMore row={row} remaining={remaining} />
      )}
    </View>
  )
}

/** A "+N" node at the end of the thread line, and a link to the rest. */
function ActivityThreadMore({
  row,
  remaining,
}: {
  row: ActivityCardRow
  remaining: string[]
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const name = useActorName(row.actor)
  const label = l({
    message: plural(remaining.length, {
      one: `View # more from ${name}`,
      other: `View # more from ${name}`,
    }),
    comment:
      'Below a few of the articles, galleries, etc. someone posted together, links to the rest of them. {name} is their display name.',
  })

  return (
    <View style={[a.flex_row, a.align_center, a.gap_md]}>
      <View
        style={[
          a.align_center,
          a.justify_center,
          a.rounded_full,
          a.border,
          t.atoms.border_contrast_low,
          {width: ACTIVITY_AVATAR_SIZE, height: ACTIVITY_AVATAR_SIZE},
        ]}>
        <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_high]}>
          +{remaining.length}
        </Text>
      </View>
      <InlineLinkText
        testID="activityThreadMore"
        to={makeActivityListLink(remaining)}
        label={label}
        emoji
        numberOfLines={1}
        onPress={() => {
          if (!metricContext) return
          ax.metric('atmosphere:activity:viewAll', {
            ...metricContext,
            subjectCount: remaining.length,
            collection: row.collection,
          })
        }}
        style={[
          a.flex_shrink,
          a.text_sm,
          a.font_semi_bold,
          a.leading_snug,
          {color: t.palette.primary_500},
        ]}>
        {label}
        {'\u00a0'}
        <ArrowRightIcon size="xs" fill={t.palette.primary_500} />
      </InlineLinkText>
    </View>
  )
}

export function ActivityWarning() {
  return (
    <Admonition type="warning">
      <Trans>This activity can’t be shown right now.</Trans>
    </Admonition>
  )
}

export function ActivityContentCard({
  content,
  recommenders,
  compact = false,
}: {
  content: AtmosphereContent
  /** Shown in an article's social proof. */
  recommenders?: DocumentRecommenders
  /** Shortens articles to their title, for a stack of cards. */
  compact?: boolean
}) {
  const logPress = useLogContentPress()
  const sendFeedback = useAtmosphereFeedback()
  const onPress = () => {
    logPress()
    sendFeedback?.('app.bsky.feed.defs#clickthroughItem')
  }
  const onShare = () => sendFeedback?.('app.bsky.feed.defs#interactionShare')
  switch (content.type) {
    case 'article':
      return (
        <Document
          /*
           * Articles from publications the viewer subscribes to get the large
           * card. Uses the server's state, so a new subscription doesn't
           * resize the card until the next load.
           */
          variant={
            !compact && content.view.publisher?.viewer?.subscription
              ? 'default'
              : 'compact'
          }
          showDescription={!compact}
          view={content.view}
          recommenders={recommenders}
          onPressCallback={onPress}
          onShareCallback={onShare}
        />
      )
    case 'publication':
      return (
        <PublicationCard
          view={content.view}
          onPressCallback={onPress}
          onShareCallback={onShare}
        />
      )
    case 'gallery':
      return <PhotoCard view={content.view} />
    case 'livestream':
      return <LivestreamCard content={content} />
  }
}
