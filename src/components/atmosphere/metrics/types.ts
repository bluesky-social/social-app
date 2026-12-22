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
 * - `appDialog`: the details dialog opened from an app card.
 * - `postEmbed`: an Atmosphere card embedded in a Bluesky post, outside the
 *   Atmosphere screen.
 */
export type AtmosphereSurface =
  'tab' | 'activityList' | 'appDialog' | 'postEmbed'

export type AtmosphereMetricContext = {
  /**
   * The tab the event happened on, or a dialog was opened from. Unset for
   * activity lists, post embeds, and dialogs opened from them.
   */
  tab?: AtmosphereTab
  surface: AtmosphereSurface
}

/** Details for an app card in the featured apps interstitial or the Apps tab. */
export type AtmosphereAppMetricContext = AtmosphereMetricContext & {
  /** The DID of the app's Bluesky profile, if it has one. */
  appProfileDid?: string
  /** The app's website. An app has a website, a profile, or both. */
  appUrl?: string
  /** The app's own category key, e.g. `writing`, if any. */
  appCategory?: string
  /**
   * 0-based, in the list the card is in: the featured apps, a For you
   * section (Featured, Popular or Latest, each starting at 0), or a
   * category's list.
   */
  position: number
  /**
   * Whether the card has social proof to show. Featured cards: the app's
   * follower count or people you follow who also follow its Bluesky profile.
   * List rows: only people you follow.
   */
  hasSocialProof: boolean
  /** Apps tab only: the category filter in use, e.g. `all`. */
  selectedCategory?: string
  /** The For you section the card is in, since `position` restarts in each. */
  forYouSection?: 'featured' | 'popular' | 'latest'
  /** The interstitial the card is in, e.g. `featuredApps` in Activity. */
  interstitial?: AtmosphereInterstitial
}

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
   * 0-based, in its list or its interstitial. Can differ between events for
   * the same content. Always 0 in post embeds.
   */
  position: number
  /** The interstitial the card is in, if any. */
  interstitial?: AtmosphereInterstitial
  /**
   * Post embeds only: the AT URI of the post the card is embedded in. For a
   * card in a quoted post, that's the quoted post.
   */
  postUri?: string
  /**
   * Post embeds only: the custom feed (including Discover) the post was
   * shown in, e.g. `feedgen|at://...`, as on `post:photoEmbed:open`. Unset
   * everywhere else, including Following, profiles, threads (except an
   * anchor opened from a custom feed), notifications and quoted posts.
   */
  feedDescriptor?: string
  /**
   * Activity only: the collection (record NSID) of the activity that got the
   * content shown, e.g. a recommend, which can differ from `collection`.
   */
  activityCollection?: string
  /**
   * Activity only: one activity, one actor's activities on several records
   * (`actorGroup`), or several actors' activity on one record
   * (`subjectGroup`).
   */
  activityGrouping?: 'single' | 'actorGroup' | 'subjectGroup'
  /**
   * Actor groups only: 0-based, among the group's cards. 0 is the lead card,
   * and the rest are the compact cards below it. Cards in one group share
   * `position`.
   */
  activityGroupPosition?: number
  /**
   * Actor groups only: how many items the "N more" row below the group's
   * cards stands for, the same on every card in the group. Unset when the
   * group has no row.
   */
  activityGroupMoreCount?: number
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
 * - `cardMenu`: a card menu's "View author profile".
 * - `liveNowRow`: a livestream's handle in the live now row.
 */
export type AtmosphereProfilePressSource =
  'activityHeader' | 'cardMenu' | 'liveNowRow'

/**
 * The Activity feed's interstitials, which show featured content outside the
 * feed's own rows: between them, or for `liveNow`, above them.
 */
export type AtmosphereInterstitial =
  'featuredApps' | 'recommendedPublications' | 'liveNow'

/** Interstitials in the feed's rows, unlike `liveNow` above them. */
export type AtmosphereFeedInterstitial = Exclude<
  AtmosphereInterstitial,
  'liveNow'
>

/**
 * A content card's menus:
 * - `options`: the "..." menu.
 * - `share`: the share button's menu.
 */
export type AtmosphereMenu = 'options' | 'share'
