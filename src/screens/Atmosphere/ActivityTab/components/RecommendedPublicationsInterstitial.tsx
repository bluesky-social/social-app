import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {InterstitialFrame} from '#/screens/Atmosphere/ActivityTab/components/Interstitial'
import {useRecommendationFeedback} from '#/screens/Atmosphere/ActivityTab/data/useRecommendationFeedback'
import {
  type RecommendedPublication as RecommendedPublicationItem,
  useRecommendedPublicationsQuery,
} from '#/screens/Atmosphere/ActivityTab/data/useRecommendedPublicationsQuery'
import {atoms as a, useTheme} from '#/alf'
import {
  AtmosphereFeedbackProvider,
  useAtmosphereFeedback,
} from '#/components/atmosphere/feedFeedback'
import {getContentMetricContextProps} from '#/components/atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  type SeenCarousel,
  useAtmosphereMetricContext,
  useLogCarouselImpressions,
  useLogContentPress,
} from '#/components/atmosphere/metrics/context'
import {PublicationCard} from '#/components/atmosphere/standardSite/PublicationCard'
import * as Gallery from '#/components/Gallery'
import {Newspaper_Stroke2_Corner2_Rounded as PublicationIcon} from '#/components/icons/Newspaper'
import * as Skeleton from '#/components/Skeleton'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'

const CARD_WIDTH = 320

/** Iris-recommended publications, with a skeleton while they load. */
export function RecommendedPublicationsInterstitial({
  seenCarousel,
}: {
  /** Set once the slot is seen, so the cards log impressions. */
  seenCarousel?: SeenCarousel
}) {
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const {data, isPending} = useRecommendedPublicationsQuery()
  const feedback = useRecommendationFeedback(data)
  const publications = data?.items ?? []
  useLogCarouselImpressions(
    seenCarousel,
    publications,
    item => item.content.view.uri,
    (item, position) => {
      const metric = getPublicationMetric(item, position)
      if (metricContext && metric) {
        ax.metric('atmosphere:content:impression', {
          ...metricContext,
          ...metric,
        })
      }
    },
  )

  if (!isPending && !publications.length) return null

  return (
    <InterstitialFrame
      testID="activityFeedRecommendedPublications"
      icon={PublicationIcon}
      title={l`Recommended publications`}
      subtitle={l({
        message: 'Longform writing across many platforms',
        comment:
          'Under the “Recommended publications” heading in the Activity feed.',
      })}>
      <View style={a.px_lg}>
        {isPending ? (
          <RecommendedPublicationsSkeleton />
        ) : (
          <Gallery.Root
            stretch
            label={l`Recommended publications`}
            testID="activityFeedPublicationsGallery">
            {publications.map((item, index) => {
              const publication = item.content.view
              return (
                <Gallery.Item key={publication.uri} label={publication.title}>
                  {focusProps => (
                    <View style={[a.flex_grow, {width: CARD_WIDTH}]}>
                      <AtmosphereContentItem
                        item={getPublicationMetric(item, index)}>
                        <AtmosphereFeedbackProvider
                          value={feedback.forItem(item)}>
                          <RecommendedPublication
                            publication={publication}
                            focusProps={focusProps}
                          />
                        </AtmosphereFeedbackProvider>
                      </AtmosphereContentItem>
                    </View>
                  )}
                </Gallery.Item>
              )
            })}
          </Gallery.Root>
        )}
      </View>
    </InterstitialFrame>
  )
}

function getPublicationMetric(
  {content, feedContext}: RecommendedPublicationItem,
  position: number,
) {
  return getContentMetricContextProps('publication', content.view, {
    interstitial: 'recommendedPublications',
    position,
    recommendationSource: feedContext?.split(':')[0] || undefined,
  })
}

/**
 * A publication card that logs presses. Rendered inside its
 * `AtmosphereContentItem`, which `useLogContentPress` reads.
 */
function RecommendedPublication({
  publication,
  focusProps,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  focusProps: Gallery.ItemFocusProps
}) {
  const logPress = useLogContentPress()
  const sendFeedback = useAtmosphereFeedback()
  return (
    <PublicationCard
      view={publication}
      // Carousel cards are phone-width on every screen.
      forceMobileLayout
      onPressCallback={() => {
        logPress()
        sendFeedback?.('app.bsky.feed.defs#clickthroughItem')
      }}
      focusProps={focusProps}
      style={a.flex_grow}
    />
  )
}

/** Lays out like the loaded carousel, so nothing jumps when it loads. */
function RecommendedPublicationsSkeleton() {
  const {t: l} = useLingui()

  return (
    <View
      testID="activityFeedRecommendedPublicationsSkeleton"
      accessibilityRole="progressbar"
      accessibilityLabel={l`Loading recommended publications`}
      accessibilityHint=""
      style={[a.flex_row, a.gap_sm, a.overflow_hidden]}>
      <PublicationCardSkeleton />
      <PublicationCardSkeleton />
    </View>
  )
}

function PublicationCardSkeleton() {
  const t = useTheme()

  return (
    <View
      style={[
        a.flex_shrink_0,
        a.overflow_hidden,
        a.rounded_lg,
        a.border,
        t.atoms.bg,
        t.atoms.border_contrast_low,
        {width: CARD_WIDTH},
      ]}>
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.gap_md,
          a.p_md,
          t.atoms.bg_contrast_25,
        ]}>
        <Skeleton.Block style={[a.rounded_sm, {width: 48, height: 48}]} />
        {/*
         * Two title lines: in a card this narrow, one title usually wraps,
         * and the carousel takes its tallest card's height.
         */}
        <Skeleton.Col style={[a.gap_2xs]}>
          <View>
            <Skeleton.Text style={[a.text_lg, a.leading_tight, a.w_full]} />
            <Skeleton.Text style={[a.text_lg, a.leading_tight, {width: 100}]} />
          </View>
          <Skeleton.Text style={[a.text_sm, {width: 120}]} />
        </Skeleton.Col>
      </View>
      <View style={[a.gap_sm, a.px_md, a.pt_md]}>
        <View>
          <Skeleton.Text style={[a.text_sm, a.w_full]} />
          <Skeleton.Text style={[a.text_sm, a.w_full]} />
          <Skeleton.Text style={[a.text_sm, {width: 180}]} />
        </View>
        <Skeleton.Row style={[a.align_center, a.gap_xs]}>
          <Skeleton.Circle size={20} />
          <Skeleton.Text style={[a.text_sm, {width: 120}]} />
        </Skeleton.Row>
      </View>
      <View style={[a.px_md, a.pt_md, a.pb_md]}>
        <Skeleton.Block style={[a.rounded_full, {width: 110, height: 33}]} />
      </View>
    </View>
  )
}
