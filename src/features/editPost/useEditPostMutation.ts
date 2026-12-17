import {AtUri, toDatetimeString} from '@atproto/syntax'
import {type RichText} from '@bsky/sdk/richtext'
import {useMutation, useQueryClient} from '@tanstack/react-query'

import {until} from '#/lib/async/until'
import {type SelfLabel} from '#/lib/moderation'
import {matchXrpcError} from '#/lib/xrpc-error'
import {updatePostShadow} from '#/state/cache/post-shadow'
import {useAppviewClient, usePdsClient} from '#/state/session'
import {resolveRichText} from '#/components/ComposerV2/utils/resolveRichText'
import {app, com} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {markEditUnconfirmed} from './unconfirmedEdits'
import {
  withAddedSelfLabels,
  withImageAltText,
  withViewImageAltText,
} from './util'

export class PostChangedError extends Error {
  constructor() {
    super('Post changed since the edit started')
  }
}

/**
 * The PDS saved the edit, but the AppView didn't show it in time. It may just
 * be slow, or it may have rejected the edit: it only accepts one edit, within
 * the edit window, that changes nothing but the text, facets, langs and alt
 * text, and adds self-labels without removing any.
 */
export class EditNotConfirmedError extends Error {
  constructor() {
    super('The AppView did not show the edit in time')
  }
}

export type EditPostInput = {
  post: app.bsky.feed.defs.PostView
  /**
   * The edited text, or undefined to keep the original text and facets as
   * they are.
   */
  richtext: RichText | undefined
  langs: string[]
  alts: string[]
  labels: SelfLabel[]
}

export function useEditPostMutation() {
  const pdsClient = usePdsClient()
  const appviewClient = useAppviewClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      post,
      richtext,
      langs,
      alts,
      labels,
    }: EditPostInput) => {
      const uri = new AtUri(post.uri)
      const repo = uri.host
      const collection = app.bsky.feed.post.$type
      const rkey = uri.rkey

      /*
       * Edit the record as the PDS has it rather than the AppView's copy, and
       * swap on the CID the composer was opened with, so the edit can't
       * overwrite a change made elsewhere.
       */
      const current = await pdsClient.call(com.atproto.repo.getRecord, {
        repo,
        collection,
        rkey,
      })
      if (
        current.cid !== post.cid ||
        !bsky.isType(app.bsky.feed.post, current.value)
      ) {
        throw new PostChangedError()
      }
      const original = current.value

      let text = original.text
      let facets = original.facets
      if (richtext) {
        const rt = await resolveRichText({appviewClient, text: richtext.text})
        text = rt.text
        facets = rt.facets?.length ? rt.facets : undefined
      }

      const record: app.bsky.feed.post.Main = {
        ...original,
        text,
        facets,
        langs: langs.length ? langs : undefined,
        embed: withImageAltText(original.embed, alts),
        labels: withAddedSelfLabels(original, labels),
      }
      if (!record.facets) delete record.facets
      if (!record.langs) delete record.langs
      if (!record.labels) delete record.labels

      const {cid} = await pdsClient
        .call(com.atproto.repo.putRecord, {
          repo,
          collection,
          rkey,
          record,
          swapRecord: post.cid,
        })
        .catch(e => {
          if (matchXrpcError(e, com.atproto.repo.putRecord) === 'InvalidSwap') {
            throw new PostChangedError()
          }
          throw e
        })

      /*
       * The PDS accepts any update, so check that the AppView took it before
       * telling the user it worked.
       */
      const accepted = await until(
        15,
        1e3,
        res => res?.posts[0]?.cid === cid,
        () =>
          appviewClient.call(app.bsky.feed.getPosts, {
            uris: [post.uri],
          }),
      )
      if (!accepted) {
        markEditUnconfirmed(post.uri)
        throw new EditNotConfirmedError()
      }

      return {cid, record}
    },
    onSuccess: ({cid, record}, {post, alts}) => {
      updatePostShadow(queryClient, post.uri, {
        edit: {
          cid,
          record,
          editedAt: toDatetimeString(new Date()),
          embed: withViewImageAltText(post.embed, alts),
        },
      })
    },
  })
}
