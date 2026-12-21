import {
  isBskyCustomFeedUrl,
  isBskyListUrl,
  isBskyPostUrl,
  isBskyStarterPackUrl,
  isBskyStartUrl,
  isShortLink,
} from '#/lib/strings/url-helpers'

export type AttachmentSlot = 'record' | 'media'

/**
 * Where an added URL waits while it resolves: a known record URL reserves
 * the record slot, a known card URL the media slot, and an ambiguous URL the
 * post's internal link lane, which reserves neither.
 */
export type UriTarget = AttachmentSlot | 'link'

/**
 * Reserve a destination synchronously using the same record URL patterns as
 * resolveLink. A result for a different slot is rejected rather than moved
 * into a slot that may have acquired another attachment in the meantime.
 *
 * Short links (`go.bsky.app`) are the one ambiguous kind: most are ordinary
 * outbound links, but some expand to records such as starter packs. They wait
 * in the link lane and land in whichever slot their result belongs to.
 */
export function classifyUriTarget({uri}: {uri: string}): UriTarget {
  if (isShortLink(uri)) return 'link'
  if (
    isBskyPostUrl(uri) ||
    isBskyCustomFeedUrl(uri) ||
    isBskyListUrl(uri) ||
    isBskyStarterPackUrl(uri) ||
    isBskyStartUrl(uri)
  ) {
    return 'record'
  }
  return 'media'
}
