import {type ModerationUI} from '@bsky/sdk/moderation'

import {type AtmosphereInterstitial} from '#/screens/Atmosphere/metrics/types'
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

/** Content rows before the first interstitial. */
const FIRST_INTERSTITIAL_AFTER = 2
/** Content rows between interstitials after the first. */
const INTERSTITIAL_EVERY = 15

/**
 * A full-width module between feed rows, such as the featured apps carousel.
 * It loads its own data, and renders nothing if there's none.
 */
export type DiscoverFeedInterstitial = {
  key: string
  type: AtmosphereInterstitial
}

export type DiscoverFeedRow =
  | {
      kind: 'recommended'
      key: string
      item: RecommendedItem
      /** 0-based, among the recommendations in the feed, for feed feedback. */
      recommendationPosition: number
    }
  | {kind: 'interstitial'; key: string; interstitial: DiscoverFeedInterstitial}

/**
 * Lays out the Discover feed: the recommendations in order, with the first
 * interstitial after 2 of them and each next one 15 rows later.
 *
 * An interstitial is only placed when another recommendation follows it, so
 * it never starts the feed, ends it, or shows without any recommendations.
 */
export function mixDiscoverFeed({
  recommendations,
  interstitials = [],
}: {
  /** In recommendation order. */
  recommendations: RecommendedItem[]
  /** In order; placed at fixed slots. */
  interstitials?: DiscoverFeedInterstitial[]
}): DiscoverFeedRow[] {
  const rows: DiscoverFeedRow[] = []
  let nextInterstitial = 0

  recommendations.forEach((item, index) => {
    const slot = index - FIRST_INTERSTITIAL_AFTER
    if (
      slot >= 0 &&
      slot % INTERSTITIAL_EVERY === 0 &&
      nextInterstitial < interstitials.length
    ) {
      const interstitial = interstitials[nextInterstitial++]
      rows.push({
        kind: 'interstitial',
        key: `interstitial:${interstitial.key}`,
        interstitial,
      })
    }
    rows.push({
      kind: 'recommended',
      key: `recommended:${item.reqId}:${item.content.view.uri}`,
      item,
      recommendationPosition: index,
    })
  })

  return rows
}
