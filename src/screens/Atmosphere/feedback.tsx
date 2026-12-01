import {createContext, useContext} from 'react'
import {type AtUriString, parseAtUriString} from '@atproto/syntax'

import {useSession} from '#/state/session'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {
  type UnspeccedInteractionPayload,
  useFeedFeedbackCore,
} from '#/features/feedFeedback'
import {type app, place, site, social} from '#/lexicons'

export type AtmosphereFeedback = (
  event: app.bsky.feed.defs.Interaction['event'],
  payload?: UnspeccedInteractionPayload,
) => void

export type AtmosphereFeedbackForContent = (
  content: AtmosphereContent,
) => AtmosphereFeedback | undefined

const Context = createContext<AtmosphereFeedback | undefined>(undefined)
Context.displayName = 'AtmosphereFeedbackContext'

export const AtmosphereFeedbackProvider = Context.Provider

/** Undefined outside a recommended card, including ordinary post embeds. */
export function useAtmosphereFeedback() {
  return useContext(Context)
}

/** Curated sections omit a recommendation ID and do not accept feedback. */
export function useExploreFeedback(
  destination: {feedUri: string | undefined; feedDid: string},
  reqId: string | undefined,
): AtmosphereFeedbackForContent {
  const {hasSession} = useSession()
  const {enabled, sendInteraction} = useFeedFeedbackCore({
    ...destination,
    enabled: hasSession && !!reqId,
    viewContext: 'feed',
  })
  return content => {
    if (!enabled || !reqId) return
    const uri = getAtmosphereFeedbackUri(content)
    if (!uri) return
    return (event, payload) =>
      sendInteraction({
        item: uri,
        event,
        reqId,
        ...(payload ? {payload} : {}),
      })
  }
}

/** External URLs are presentation identities, not feedback record identities. */
export function getAtmosphereFeedbackUri({type, view}: AtmosphereContent) {
  const collection = {
    article: site.standard.document.$type,
    publication: site.standard.publication.$type,
    gallery: social.grain.gallery.$type,
    livestream: place.stream.livestream.$type,
  }[type]
  const records = new Set<AtUriString>()
  for (const {uri} of view.associatedRefs ?? []) {
    const parsed = parseAtUriString(uri)
    if (
      parsed.success &&
      parsed.value.collection === collection &&
      parsed.value.rkey &&
      !parsed.value.query &&
      !parsed.value.hash
    ) {
      records.add(uri)
    }
  }
  // Multiple source records can hydrate to the same URL; don't guess a target.
  return records.size === 1 ? records.values().next().value : undefined
}
