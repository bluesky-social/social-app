import {useMemo} from 'react'

import {useAnalytics} from '#/analytics'
import {IS_DEV} from '#/env'

export function useIsBskyTeam() {
  const ax = useAnalytics()
  return useMemo(
    () => ax.features.enabled(ax.features.IsBskyTeam),
    [ax.features],
  )
}

/**
 * Whether the Bluesky internal settings, and the features they enable, are
 * available. Dev builds always have access.
 */
export function useCanUseInternalSettings() {
  const isBskyTeam = useIsBskyTeam()
  return isBskyTeam || IS_DEV
}
