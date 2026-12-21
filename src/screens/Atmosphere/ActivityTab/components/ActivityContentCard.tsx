import {type AtmosphereContent} from '#/components/atmosphere/content'
import {useAtmosphereFeedback} from '#/components/atmosphere/feedFeedback'
import {useLogContentPress} from '#/components/atmosphere/metrics/context'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {
  Document,
  type DocumentRecommenders,
} from '#/components/atmosphere/standardSite/Document'
import {PublicationCard} from '#/components/atmosphere/standardSite/PublicationCard'

/**
 * The card for a piece of content, logging presses and sending feed feedback
 * when inside a recommendation scope.
 */
export function ActivityContentCard({
  content,
  variant = 'default',
  recommenders,
  enableAuthorBylineFallback = false,
}: {
  content: AtmosphereContent
  /** `compact` for the cards below a group's lead card. */
  variant?: 'default' | 'compact'
  /** Shown in an article's social proof. */
  recommenders?: DocumentRecommenders
  /** For recommended items: articles without a publication show their author. */
  enableAuthorBylineFallback?: boolean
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
          variant={variant}
          view={content.view}
          recommenders={recommenders}
          enableAuthorBylineFallback={enableAuthorBylineFallback}
          onPressCallback={onPress}
          onShareCallback={onShare}
        />
      )
    case 'publication':
      return (
        <PublicationCard
          variant={variant}
          view={content.view}
          onPressCallback={onPress}
          onShareCallback={onShare}
        />
      )
    case 'gallery':
      return (
        <PhotoCard
          variant={variant}
          view={content.view}
          onPressCallback={onPress}
        />
      )
    // Livestreams only show in the live now row, never as activity.
    case 'livestream':
      return null
  }
}
