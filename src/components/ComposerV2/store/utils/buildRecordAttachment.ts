import {isQuoteAuthorBlocked} from '#/components/ComposerV2/store/linkResolver'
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
  attachment,
}: {
  attachment: RecordAttachmentValue
}): RecordAttachment {
  if (
    attachment.kind === 'post' &&
    isQuoteAuthorBlocked({post: attachment.view})
  ) {
    return {
      state: 'failed',
      uri: attachment.record.uri,
      code: 'quote-author-blocked',
      retryable: false,
    }
  }
  return {state: 'resolved', ...attachment, record: {...attachment.record}}
}
