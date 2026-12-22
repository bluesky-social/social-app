import {type Client, lexEquals, lexToJson} from '@atproto/lex'

import {until} from '#/lib/async/until'
import {app} from '#/lexicons'

/**
 * Wait until the drafts index lists the draft with the contents just saved.
 * Saves are acknowledged before the index catches up, and after an update
 * the ID alone can still come back with the previous contents, so this
 * compares the draft itself, as the existing composer's save does. Resolves
 * whether the save was seen before the retries ran out; it never throws.
 */
export function waitForDraftIndex({
  client,
  draftId,
  draft,
  retries = 5,
  delayMs = 1000,
}: {
  client: Client
  draftId: string
  draft: app.bsky.draft.defs.Draft
  retries?: number
  delayMs?: number
}): Promise<boolean> {
  /* Normalize optional fields the same way as the JSON sent to the server. */
  const expected = lexToJson(draft)
  return until(
    retries,
    delayMs,
    data =>
      data?.drafts.some(
        view =>
          view.id === draftId && lexEquals(lexToJson(view.draft), expected),
      ) ?? false,
    () => client.call(app.bsky.draft.getDrafts, {limit: 100}),
  )
}
