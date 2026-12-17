import {isBlockedQuote} from '#/components/ComposerV2/store/linkResolver'
import {
  type RecordAttachment,
  type RecordAttachmentValue,
} from '#/components/ComposerV2/store/types'

/**
 * The slot state for an already-resolved record. A post whose author is
 * blocked, in either direction, becomes the same permanent failure the link
 * resolver produces, so no path can attach a quote the resolver would refuse.
 */
export function buildRecordAttachment({
  value,
}: {
  value: RecordAttachmentValue
}): RecordAttachment {
  if (value.kind === 'post' && isBlockedQuote({view: value.view})) {
    return {
      state: 'failed',
      uri: value.record.uri,
      code: 'blocked-author',
      retryable: false,
    }
  }
  return {state: 'resolved', ...value, record: {...value.record}}
}
