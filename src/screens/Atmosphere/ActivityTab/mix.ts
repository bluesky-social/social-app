import {type ModerationUI} from '@bsky/sdk/moderation'

import {type ActivityRow} from '#/screens/Atmosphere/activity/rows'
import {type AtmosphereFeedInterstitial} from '#/screens/Atmosphere/metrics/types'
import {type AtmosphereContent} from '#/components/atmosphere/content'

/** One recommendation from the recommended activity endpoint. */
export type RecommendedItem = {
  /** Kept on each row so stale visibility callbacks cannot use a new request. */
  reqId: string
  /** Opaque recommendation source, echoed back with feedback. */
  feedContext?: string
  content: AtmosphereContent
  moderation: ModerationUI
}

/** Fewest activity rows before each mixed-in recommendation. */
const MIN_RECOMMENDATION_GAP = 3
/** Most activity rows before each mixed-in recommendation. */
const MAX_RECOMMENDATION_GAP = 10
/** Content rows before the first interstitial. Headers don't count. */
const FIRST_INTERSTITIAL_AFTER = 2
/** Content rows between interstitials after the first. */
const INTERSTITIAL_EVERY = 15

/**
 * A full-width module between feed rows, such as the featured apps carousel.
 * It loads its own data, and renders nothing if there's none.
 */
export type ActivityFeedInterstitial = {
  key: string
  type: AtmosphereFeedInterstitial
}

export type ActivityFeedRow =
  | {kind: 'activity'; key: string; row: ActivityRow}
  | {
      kind: 'recommended'
      key: string
      item: RecommendedItem
      /** 0-based, among the recommendations in the feed, for feed feedback. */
      recommendationPosition: number
      /**
       * Mixed into activity, so it's labeled on its own. Rows after the
       * section header aren't.
       */
      eyebrow: boolean
    }
  | {
      /** Starts the recommendations that follow the end of activity. */
      kind: 'recommendedHeader'
      key: string
      /** Whether there was activity above it, so the viewer is caught up. */
      caughtUp: boolean
    }
  | {kind: 'interstitial'; key: string; interstitial: ActivityFeedInterstitial}

/**
 * Mixes recommendations, and later interstitials, into the activity timeline.
 * Activity keeps its time order, with a recommendation after a random 3 to 10
 * rows. Once activity runs out, the rest of the recommendations follow under a
 * header, so a viewer with little or no activity still gets a feed.
 *
 * Each page's rows depend only on the pages before it, so loading another
 * page appends rows without moving any already shown.
 */
export function mixActivityFeed({
  activityPages,
  recommendations,
  interstitials = [],
  isLastPage,
  random,
}: {
  /** Each timeline page's rows, in order. */
  activityPages: ActivityRow[][]
  /** In recommendation order. */
  recommendations: RecommendedItem[]
  /** In order; placed at fixed slots. */
  interstitials?: ActivityFeedInterstitial[]
  /** Whether the last page ended the timeline. */
  isLastPage: boolean
  /**
   * Returns a number in [0, 1), like `Math.random`. Use `seededRandom` so the
   * spacing stays put when the rows are recomputed or another page loads.
   */
  random: () => number
}): {pages: ActivityFeedRow[][]; recommendedItems: RecommendedItem[]} {
  /** Content already shown as activity, which a recommendation would repeat. */
  const shownUris = new Set<string>()
  const recommendedItems: RecommendedItem[] = []
  let nextRecommendation = 0
  let nextInterstitial = 0
  /** Interstitials whose slot has come up, placed or not. */
  let interstitialsDue = 0
  let activitySinceRecommendation = 0
  let rowCount = 0
  const nextGap = () =>
    MIN_RECOMMENDATION_GAP +
    Math.floor(random() * (MAX_RECOMMENDATION_GAP - MIN_RECOMMENDATION_GAP + 1))
  let recommendationGap = nextGap()

  const takeRecommendation = () => {
    while (nextRecommendation < recommendations.length) {
      const item = recommendations[nextRecommendation++]
      if (!shownUris.has(item.content.view.uri)) return item
    }
  }

  const pages = activityPages.map((activityRows, pageIndex) => {
    for (const row of activityRows) {
      if (row.kind === 'card') shownUris.add(row.content.view.uri)
    }

    const rows: ActivityFeedRow[] = []
    /**
     * Adds a content row, then any interstitial due after it. An interstitial
     * never sits right under a header, which skips this, or a mixed-in
     * recommendation; it waits for the next row instead.
     */
    const push = (row: ActivityFeedRow) => {
      rows.push(row)
      rowCount++
      const slot = rowCount - FIRST_INTERSTITIAL_AFTER
      if (slot >= 0 && slot % INTERSTITIAL_EVERY === 0) interstitialsDue++
      if (
        nextInterstitial < Math.min(interstitialsDue, interstitials.length) &&
        !(row.kind === 'recommended' && row.eyebrow)
      ) {
        const interstitial = interstitials[nextInterstitial++]
        rows.push({
          kind: 'interstitial',
          key: `interstitial:${interstitial.key}`,
          interstitial,
        })
      }
    }
    const pushRecommendation = (item: RecommendedItem, eyebrow: boolean) => {
      push({
        kind: 'recommended',
        key: `recommended:${item.reqId}:${item.content.view.uri}`,
        item,
        recommendationPosition: recommendedItems.length,
        eyebrow,
      })
      recommendedItems.push(item)
    }

    for (const row of activityRows) {
      push({kind: 'activity', key: `activity:${row.key}`, row})
      activitySinceRecommendation++
      // Not right after an interstitial either; it waits for the next row.
      const followsInterstitial = rows[rows.length - 1]?.kind === 'interstitial'
      if (
        activitySinceRecommendation >= recommendationGap &&
        !followsInterstitial
      ) {
        const item = takeRecommendation()
        if (item) pushRecommendation(item, true)
        activitySinceRecommendation = 0
        recommendationGap = nextGap()
      }
    }

    if (isLastPage && pageIndex === activityPages.length - 1) {
      let item = takeRecommendation()
      if (item) {
        rows.push({
          kind: 'recommendedHeader',
          key: 'recommendedHeader',
          caughtUp: rowCount > 0,
        })
      }
      while (item) {
        pushRecommendation(item, false)
        item = takeRecommendation()
      }
    }

    return rows
  })

  return {pages, recommendedItems}
}

/**
 * A repeatable `random` for `mixActivityFeed`: the same seed, such as a
 * recommendation request's ID, gives the same sequence (mulberry32).
 */
export function seededRandom(seed: string) {
  let state = 0
  for (let i = 0; i < seed.length; i++) {
    state = Math.imul(state ^ seed.charCodeAt(i), 0x5bd1e995)
    state ^= state >>> 15
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
