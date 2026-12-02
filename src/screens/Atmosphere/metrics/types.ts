/*
 * Types only, so `#/analytics/metrics/types` can import them.
 */

/**
 * The Atmosphere screen's tabs. `'combined'` is the Activity tab, named after
 * the feed it replaced; the value is kept so analytics stay comparable.
 */
export type AtmosphereTab = 'combined' | 'apps'

/**
 * Where in Atmosphere an event happened:
 * - `tab`: one of the Atmosphere screen's tabs.
 * - `activityList`: the activity list opened from a grouped content count.
 * - `photoDialog`: the photo dialog opened from a gallery card.
 * - `appDialog`: the details dialog opened from an Apps tab card.
 */
export type AtmosphereSurface =
  'tab' | 'activityList' | 'photoDialog' | 'appDialog'

export type AtmosphereMetricContext = {
  /**
   * The tab the event happened on, or a dialog was opened from. Unset for
   * activity lists and dialogs opened from them.
   */
  tab?: AtmosphereTab
  surface: AtmosphereSurface
}

/**
 * Details for the featured apps interstitial and the Apps directory. App cards do
 * not log impressions; these events count actions, not people who saw the card.
 */
export type AtmosphereAppMetricContext = AtmosphereMetricContext & {
  /** The DID of the app's Bluesky profile, if it has one. */
  appProfileDid?: string
  /** The app's website. An app has a website, a profile, or both. */
  appUrl?: string
  /** The app's own category key, e.g. `writing`, if any. */
  appCategory?: string
  /** 0-based, in the featured apps or the Apps tab's filtered list. */
  position: number
  /**
   * Whether the card shows social proof: the app's follower count and/or
   * people you follow who also follow its Bluesky profile.
   */
  hasSocialProof: boolean
  /** Apps tab only: the category filter in use, e.g. `all`. */
  selectedCategory?: string
}

/**
 * Groups of content outside the feed's own rows: the featured sections the
 * Activity feed's interstitials show, and the live now row above the feed.
 */
type AtmosphereSection = 'apps' | 'photos' | 'publications' | 'liveNow'

/** One content card, as reported by Atmosphere's content events. */
export type AtmosphereContentMetricContext = AtmosphereMetricContext & {
  /**
   * The AT URI of the content's own record, such as the article, which also
   * keys it across responses. On a recommendation it's the recommended
   * article, not the recommendation.
   */
  uri: string
  /** The collection (record NSID) in `uri`. */
  collection: string
  /** The DID in `uri`: whoever owns the content. */
  authorDid: string
  /**
   * 0-based, in its list or its section. Can differ between events for the
   * same content.
   */
  position: number
  /** The featured section or row the card is in. */
  section?: Exclude<AtmosphereSection, 'apps'>
  /**
   * Activity only: the collection (record NSID) of the activity that got the
   * content shown, e.g. a recommend, which can differ from `collection`.
   */
  activityReferrerCollection?: string
  /**
   * Activity only: one activity, one actor's activities on several records
   * (`actorGroup`), or several actors' activity on one record
   * (`subjectGroup`).
   */
  activityReferrerGrouping?: 'single' | 'actorGroup' | 'subjectGroup'
  /**
   * Activity tab recommendations only, so it's unset on activity: `mixed`
   * when mixed into activity, or `tail` when filling the feed after activity
   * runs out.
   */
  recommendationPlacement?: 'mixed' | 'tail'
  /**
   * Activity tab recommendations only: the source that picked it, e.g.
   * `atmosphere_friends`. This is the server's `feedContext` up to its first
   * colon, which leaves out details such as topic and language. Unset when
   * the server didn't say.
   */
  recommendationSource?: string
}

/**
 * Where a profile link was pressed:
 * - `activityHeader`: an actor named above activity.
 * - `cardAuthor`: a content card's author, e.g. a gallery's author or an
 *   article's byline.
 * - `cardMenu`: a card menu's "View author profile".
 * - `photoDialog`: the photo dialog's author.
 * - `liveNowRow`: a livestream's handle in the live now row.
 */
export type AtmosphereProfilePressSource =
  'activityHeader' | 'cardAuthor' | 'cardMenu' | 'photoDialog' | 'liveNowRow'

/** The Activity feed's interstitials, which show featured content between rows. */
export type AtmosphereInterstitial =
  'featuredApps' | 'recommendedPublications' | 'recommendedPhotos'
