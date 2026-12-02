import {PROD_DEFAULT_FEED} from '#/lib/constants'

type FeedbackDestination = {
  /** Set to undefined to disable feedback and its menu options for this scope. */
  feedUri: string | undefined
  feedDid: string
}

/** The feedback-only feed for the Activity feed's recommendations. */
export const RECOMMENDATIONS_FEEDBACK: FeedbackDestination = {
  feedUri: PROD_DEFAULT_FEED('atmosphere-activity'),
  feedDid: 'did:web:discover.bsky.app',
}
