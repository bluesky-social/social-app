import {isValidDid, parseAtUriString} from '@atproto/syntax'

import {
  ATMOSPHERE_CONTENT_COLLECTIONS,
  type AtmosphereContent,
} from '#/components/atmosphere/content'
import {type AtmosphereContentMetricContext} from './types'

/**
 * Props for `AtmosphereContentItem`: `uri`, `collection` and `authorDid` come
 * from the AT URI of the card's own record, e.g. the article, not the
 * recommendation that surfaced it. Returns undefined, so the card logs
 * nothing, if the view doesn't reference that record.
 */
export function getContentMetricContextProps(
  contentType: AtmosphereContent['type'],
  view: {associatedRefs?: {uri: string}[]},
  rest: Omit<
    AtmosphereContentMetricContext,
    'tab' | 'surface' | 'uri' | 'collection' | 'authorDid'
  >,
) {
  const collection = ATMOSPHERE_CONTENT_COLLECTIONS[contentType]
  for (const {uri} of view.associatedRefs ?? []) {
    const parsed = parseAtUriString(uri)
    if (
      parsed.success &&
      parsed.value.collection === collection &&
      isValidDid(parsed.value.authority)
    ) {
      return {...rest, uri, collection, authorDid: parsed.value.authority}
    }
  }
}
