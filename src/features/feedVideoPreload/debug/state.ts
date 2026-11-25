import {
  setVideoDebugOverrides,
  type VideoDebugOverrides,
  type VideoPreloadState,
} from '@bsky.app/video'

/*
 * Dev-only. Native keeps the overrides until they're cleared, so they're
 * mirrored here for the settings screen to show after it remounts.
 */
let overrides: VideoDebugOverrides = {}

export function getVideoDebugOverrides() {
  return overrides
}

/** Merges into the current overrides. Pass `undefined` to clear one. */
export function updateVideoDebugOverrides(next: VideoDebugOverrides) {
  overrides = {...overrides, ...next}
  for (const key of Object.keys(overrides) as (keyof VideoDebugOverrides)[]) {
    if (overrides[key] === undefined) delete overrides[key]
  }
  setVideoDebugOverrides(Object.keys(overrides).length > 0 ? overrides : null)
  return overrides
}

/** One line, for the overlay and for reading back from the accessibility tree. */
export function formatPreloadSummary(state: VideoPreloadState) {
  const {counts, stats} = state
  return [
    'video',
    `tier=${state.tier}`,
    `pressure=${state.pressure}`,
    `prepared=${counts.prepared}`,
    `prefetched=${counts.prefetched}`,
    `inUse=${counts.inUse}`,
    `parked=${counts.parked}`,
    `hits=${stats.preparedHits}`,
    `cold=${stats.coldStarts}`,
    `wasted=${stats.wastedPrepares}`,
  ].join(' ')
}

export function formatPreloadBudget(state: VideoPreloadState) {
  const {budget, stats} = state
  return [
    'budget',
    `prepared=${budget.prepared}`,
    `prefetched=${budget.prefetched}`,
    `buffer=${budget.forwardBufferSeconds}s`,
    `maxHeight=${budget.maxStartHeight}`,
    `learned=${state.learnedMaxPrepared ?? 'none'}`,
    `dataConstrained=${state.isDataConstrained}`,
    `reasons=${state.pressureReasons.join(',') || 'none'}`,
    `evictions=${stats.evictions}`,
    `decoderFailures=${stats.decoderFailures}`,
  ].join(' ')
}
