import {Trans, useLingui} from '@lingui/react/macro'

import {useInterestsDisplayNames} from '#/lib/interests'
import {Eyebrow} from '#/screens/Atmosphere/ActivityTab/components/Eyebrow'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {Sparkle_Stroke2_Corner0_Rounded_Filled as SparkleIcon} from '#/components/icons/Sparkle'

/** Labels a mixed-in recommendation, without exposing unknown server values. */
export function RecommendedEyebrow({
  contentType,
  feedContext,
}: {
  contentType: AtmosphereContent['type']
  feedContext?: string
}) {
  const reason = useRecommendationReason(feedContext)

  return (
    <Eyebrow
      testID="recommendedEyebrow"
      icon={SparkleIcon}
      titleText={
        contentType === 'article' ? (
          <Trans comment="Eyebrow introducing an individual article recommendation in the Activity feed. A reason may appear on the line below.">
            Recommended article
          </Trans>
        ) : contentType === 'gallery' ? (
          <Trans comment="Eyebrow introducing an individual photo gallery recommendation in the Activity feed. A reason may appear on the line below.">
            Recommended gallery
          </Trans>
        ) : (
          <Trans comment="Eyebrow introducing an individual recommendation in the Activity feed. A reason may appear on the line below.">
            Recommended for you
          </Trans>
        )
      }
      subtitleText={reason}
    />
  )
}

/**
 * Interest names are title-case labels, which read oddly mid-sentence in
 * English, e.g. "your interest in Video Games". Acronyms like TV keep their
 * case. Other languages keep the translation as is, since their casing rules
 * differ, e.g. German capitalizes nouns.
 */
function toInlineInterest(name: string, locale: string) {
  if (!/^en\b/.test(locale)) return name
  return name.replace(/\S+/g, word =>
    word === word.toUpperCase() ? word : word.toLowerCase(),
  )
}

function useRecommendationReason(feedContext: string | undefined) {
  const {t: l, i18n} = useLingui()
  const interests = useInterestsDisplayNames()
  // The server's content language does not control the topic label's language.
  const [source, , topicKey] = feedContext?.split(':') ?? []

  switch (source) {
    case 'atmosphere_following':
      return l({
        message: 'Based on people you follow',
        comment:
          'Recommendation reason in the Activity feed: the content was posted by someone the viewer follows.',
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
          ? toInlineInterest(interests[topicKey], i18n.locale)
          : undefined
      return topic
        ? l({
            message: `Based on your interest in ${topic}`,
            comment:
              'Recommendation reason. The topic is an already translated interest name, such as Photography or Video Games, lowercased in English.',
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
