import {useEffect, useRef} from 'react'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {useSession} from '#/state/session'
import {type RecommendedItem} from '#/screens/Atmosphere/ActivityTab/data/mix'
import {
  type AtmosphereFeedback,
  getAtmosphereFeedbackUri,
} from '#/components/atmosphere/feedFeedback'
import {useAtmosphereIsActive} from '#/components/atmosphere/metrics/context'
import {useFeedFeedbackCore} from '#/features/feedFeedback'

/**
 * Adapts recommended rows to the shared feedback sender, which has no
 * knowledge of list visibility or moderation. Unlike content analytics, feed
 * impressions are deduplicated per record and recommendation request. Stale
 * or blurred rows are ignored, and inactive impressions wait for activation.
 */
export function useRecommendationFeedback(
  data:
    | {
        items: RecommendedItem[]
        recIdStr: string
        feedUri: string
        feedDid: string
      }
    | undefined,
) {
  const {hasSession} = useSession()
  const isActive = useAtmosphereIsActive()
  const {enabled, sendInteraction} = useFeedFeedbackCore({
    feedUri: data?.feedUri,
    feedDid: data?.feedDid,
    enabled: hasSession && !!data?.recIdStr && !!data.feedUri && !!data.feedDid,
    viewContext: 'feed',
  })
  const seen = useRef(new Set<string>())
  const pending = useRef(new Map<RecommendedItem, number>())
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const forItem = (item: RecommendedItem): AtmosphereFeedback | undefined => {
    const uri = getAtmosphereFeedbackUri(item.content)
    if (!enabled || !item.reqId || !uri) return
    return (event, payload) =>
      sendInteraction({
        item: uri,
        event,
        reqId: item.reqId,
        feedContext: item.feedContext,
        ...(payload ? {payload} : {}),
      })
  }

  const onItemSeen = useNonReactiveCallback(
    (item: RecommendedItem, position: number | undefined) => {
      if (
        !mounted.current ||
        position == null ||
        data?.items[position] !== item ||
        item.moderation.blur
      ) {
        return
      }
      const send = forItem(item)
      const uri = getAtmosphereFeedbackUri(item.content)
      if (!send || !uri) return
      const key = `${item.reqId}:${uri}`
      if (seen.current.has(key)) return
      if (!isActive) {
        pending.current.set(item, position)
        return
      }
      seen.current.add(key)
      send('app.bsky.feed.defs#interactionSeen')
    },
  )
  useEffect(() => {
    for (const [item, position] of pending.current) {
      if (data?.items[position] !== item) {
        pending.current.delete(item)
      } else if (isActive && enabled) {
        onItemSeen(item, position)
        pending.current.delete(item)
      }
    }
  }, [isActive, enabled, data, onItemSeen])

  return {forItem, onItemSeen}
}
