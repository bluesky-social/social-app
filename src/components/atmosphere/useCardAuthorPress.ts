import {useAtmosphereFeedback} from '#/screens/Atmosphere/feedback'
import {useLogProfilePress} from '#/screens/Atmosphere/metrics/context'

/**
 * Handles a press on a content card's author link: logs the profile press
 * and, in a feed, tells it the author was clicked through. Both do nothing
 * outside Atmosphere.
 */
export function useCardAuthorPress() {
  const logProfilePress = useLogProfilePress('cardAuthor')
  const sendFeedback = useAtmosphereFeedback()
  return (profileDid: string) => {
    logProfilePress(profileDid)
    sendFeedback?.('app.bsky.feed.defs#clickthroughAuthor')
  }
}
