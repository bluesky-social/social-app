import {isQuoteAuthorBlocked} from '#/components/ComposerV2/store/linkResolver'
import {
  type RecordAttachment,
  type RecordAttachmentValue,
} from '#/components/ComposerV2/store/types'

/**
 * The slot state for an already-resolved record. A post the link resolver
 * would refuse becomes the same permanent failure: quoting disabled by its
 * author (checked first, as the resolver does), or an author blocked in
 * either direction. So no path can attach a quote the resolver would refuse.
 */
export function buildRecordAttachment({
  attachment,
}: {
  attachment: RecordAttachmentValue
}): RecordAttachment {
  if (attachment.kind === 'post') {
    /* Appview responses skip schema validation, so tolerate missing fields. */
    const code = attachment.view?.viewer?.embeddingDisabled
      ? 'embedding-disabled'
      : isQuoteAuthorBlocked({post: attachment.view})
        ? 'quote-author-blocked'
        : undefined
    if (code) {
      return {
        state: 'failed',
        uri: attachment.record.uri,
        code,
        retryable: false,
      }
    }
  }
  return {state: 'resolved', ...attachment, record: {...attachment.record}}
}
