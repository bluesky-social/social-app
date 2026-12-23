import {type BlobRef, type Client, type EncodingString} from '@atproto/lex'

import {AbortError} from '#/lib/async/cancelable'

/**
 * The blob-upload response body: `{blob}`. lex `Client.uploadBlob` returns the
 * full XRPC response, so this helper unwraps `res.body` for callers.
 */
type UploadBlobResult = {blob: BlobRef}

/**
 * @note It is recommended, on web, to use the `file` instance of the file
 * selector input element, rather than a `data:` URL, to avoid
 * loading the file into memory. `File` extends `Blob` "file" instances can
 * be passed directly to this function.
 *
 * @param encoding Passed as the lex upload option (NEVER a content-type header
 * - lex-client throws if the encoding is set via headers).
 * @param signal Aborts the upload request.
 */
export async function uploadBlob(
  client: Client,
  input: string | Blob,
  encoding?: string,
  signal?: AbortSignal,
): Promise<UploadBlobResult> {
  try {
    let blob: Blob
    if (
      typeof input === 'string' &&
      (input.startsWith('data:') || input.startsWith('blob:'))
    ) {
      blob = await fetch(input, {signal}).then(r => r.blob())
    } else if (input instanceof Blob) {
      blob = input
    } else {
      throw new TypeError(`Invalid uploadBlob input: ${typeof input}`)
    }

    const res = await client.uploadBlob(blob, {
      /*
       * The lex encoding option is a branded mime string
       * (`${string}/${string}`); callers pass a plain mime string, so assert
       * the brand here.
       */
      encoding: encoding as EncodingString | undefined,
      signal,
    })
    return {blob: res.body.blob}
  } catch (e) {
    /*
     * lex wraps an aborted request in XrpcFetchError, and an aborted source
     * read rejects with the platform's own error.
     */
    if (signal?.aborted) throw new AbortError()
    throw e
  }
}
