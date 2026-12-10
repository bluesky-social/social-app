import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {useInterestsDisplayNames} from '#/lib/interests'
import {atoms as a, useTheme} from '#/alf'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {Sparkle_Stroke2_Corner0_Rounded_Filled as SparkleIcon} from '#/components/icons/Sparkle'
import {Text} from '#/components/Typography'

/**
 * Labels recommendations, without exposing unknown server values. With no
 * props it introduces a run of them; with a content type and feed context it
 * labels a single one and says why it was picked.
 */
export function RecommendedEyebrow({
  contentType,
  feedContext,
}: {
  contentType?: AtmosphereContent['type']
  feedContext?: string
}) {
  const t = useTheme()
  const reason = useRecommendationReason(feedContext)

  return (
    <View
      testID="recommendedEyebrow"
      // The icon is about one line tall, so it sits on the first line if the text wraps.
      style={[a.flex_row, a.align_start, a.gap_xs]}>
      <SparkleIcon size="sm" style={{color: t.palette.primary_500}} />
      <Text
        style={[
          a.flex_1,
          a.text_sm,
          a.leading_snug,
          t.atoms.text_contrast_medium,
        ]}>
        <Text style={[a.text_sm, a.font_semi_bold, a.leading_snug]}>
          {contentType === 'article' ? (
            <Trans comment="Eyebrow introducing an individual article recommendation in the Discover feed, optionally followed by a reason.">
              Recommended article
            </Trans>
          ) : contentType === 'gallery' ? (
            <Trans comment="Eyebrow introducing an individual photo gallery recommendation in the Discover feed, optionally followed by a reason.">
              Recommended gallery
            </Trans>
          ) : (
            <Trans comment="Eyebrow introducing an individual recommendation in the Discover feed, optionally followed by a reason.">
              Recommended for you
            </Trans>
          )}
        </Text>
        {reason && (
          <>
            {' \u00b7 '}
            {reason}
          </>
        )}
      </Text>
    </View>
  )
}

function useRecommendationReason(feedContext: string | undefined) {
  const {t: l} = useLingui()
  const interests = useInterestsDisplayNames()
  // The server's content language does not control the topic label's language.
  const [source, , topicKey] = feedContext?.split(':') ?? []

  switch (source) {
    case 'atmosphere_following':
      return l({
        message: 'Based on people you follow',
        comment:
          'Recommendation reason in the Discover feed: the content was posted by someone the viewer follows.',
      })
    case 'atmosphere_friends':
      return l({
        message: 'Based on people you interact with',
        comment:
          'Recommendation reason: the content was posted by someone the viewer interacts with, not necessarily someone they follow.',
      })
    case 'atmosphere_popfriends':
      return l({
        message: 'Popular with people you interact with',
        comment:
          'Recommendation reason: people the viewer interacts with engaged with this content.',
      })
    case 'atmosphere_like_neighbors':
      return l({
        message: 'Popular with people who like what you like',
        comment:
          'Recommendation reason: people with similar tastes to the viewer engaged with this content.',
      })
    case 'standard_site_topics': {
      const topic =
        topicKey && Object.hasOwn(interests, topicKey)
          ? interests[topicKey]
          : undefined
      return topic
        ? l({
            message: `Based on your interest in ${topic}`,
            comment:
              'Recommendation reason. The topic is an already translated interest name, such as Photography or Video Games.',
          })
        : l({
            message: 'Based on your interests',
            comment:
              'Recommendation reason for a topic-based recommendation when its topic has no known translated label.',
          })
    }
    case 'standard_site':
    case 'grain':
      return l({
        message: 'Popular in the Atmosphere',
        comment:
          'Recommendation reason: this content is popular across the Atmosphere, the ecosystem of apps built on the AT Protocol.',
      })
    default:
      return undefined
  }
}
