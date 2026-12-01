import {PROD_DEFAULT_FEED} from '#/lib/constants'

type FeedbackDestination = {
  /** Set to undefined to disable feedback and its menu options for this scope. */
  feedUri: string | undefined
  feedDid: string
}

/** Feedback-only feeds for Atmosphere's recommendation surfaces. */
export const RECOMMENDATIONS_FEEDBACK: FeedbackDestination = {
  feedUri: PROD_DEFAULT_FEED('atmosphere-activity'),
  feedDid: 'did:web:discover.bsky.app',
}
export const EXPLORE_PHOTOS_FEEDBACK: FeedbackDestination = {
  feedUri: PROD_DEFAULT_FEED('atmosphere-galleries'),
  feedDid: 'did:web:discover.bsky.app',
}
