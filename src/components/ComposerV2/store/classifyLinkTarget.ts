import {
  isBskyCustomFeedUrl,
  isBskyListUrl,
  isBskyPostUrl,
  isBskyStarterPackUrl,
  isBskyStartUrl,
  isShortLink,
} from '#/lib/strings/url-helpers'
import {type LinkTarget} from '#/components/ComposerV2/store/types'

/**
 * Reserve a destination synchronously using the same record URL patterns as
 * resolveLink. A result for a different slot is rejected rather than moved
 * into a slot that may have acquired another attachment in the meantime.
 *
 * Short links (`go.bsky.app`) are the one ambiguous kind: most are ordinary
 * outbound links, but some expand to records such as starter packs. They wait
 * as the pending link and land in whichever slot their result belongs to.
 */
export function classifyLinkTarget({uri}: {uri: string}): LinkTarget {
  if (isShortLink(uri)) return 'pending-link'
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
