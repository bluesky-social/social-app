import {type ModerationUI} from '@bsky/sdk/moderation'

import {type ActivityRow} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {type AtmosphereFeedInterstitial} from '#/components/atmosphere/metrics/types'

/** One recommendation from the recommended activity endpoint. */
export type RecommendedItem = {
  /** Kept on each row so stale visibility callbacks cannot use a new request. */
  reqId: string
  /** Opaque recommendation source, echoed back with feedback. */
  feedContext?: string
  content: AtmosphereContent
  moderation: ModerationUI
}

/**
 * How many activity rows go before each mixed-in recommendation, by how many
 * distinct people did the activity so far. Activity from only a few people
 * repeats itself, so it gets recommendations more often.
 */
const RECOMMENDATION_GAPS: {maxActors: number; min: number; max: number}[] = [
  {maxActors: 3, min: 1, max: 3},
  {maxActors: 10, min: 3, max: 6},
  {maxActors: Infinity, min: 8, max: 12},
]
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
 * Activity keeps its time order, with a recommendation after a random number
 * of rows, fewer when the activity so far comes from fewer people (see
 * `RECOMMENDATION_GAPS`). Once activity runs out, the rest of the
 * recommendations follow under a header, so a viewer with little or no
 * activity still gets a feed.
 *
 * Each page's rows depend only on it and the pages before it, so loading
 * another page appends rows without moving any already shown.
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
  /**
   * Distinct people who did the activity, through the current page. Counted a
   * page at a time, so the top of the feed isn't judged on its first row.
   */
  const actors = new Set<string>()
  const nextGap = () => {
    const {min, max} = RECOMMENDATION_GAPS.find(
      ({maxActors}) => actors.size <= maxActors,
    )!
    return min + Math.floor(random() * (max - min + 1))
  }
  /** Drawn once the first page's actors are counted. */
  let recommendationGap: number | undefined

  const takeRecommendation = () => {
    while (nextRecommendation < recommendations.length) {
      const item = recommendations[nextRecommendation++]
      if (!shownUris.has(item.content.view.uri)) return item
    }
  }

  const pages = activityPages.map((activityRows, pageIndex) => {
    for (const row of activityRows) {
      if (row.kind !== 'card') continue
      shownUris.add(row.content.view.uri)
      for (const actor of row.actors) actors.add(actor.did)
    }
    // A gap already underway keeps its length; the next one uses the new count.
    recommendationGap ??= nextGap()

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
