import {AtUri, toDatetimeString} from '@atproto/syntax'
import {type RichText} from '@bsky/sdk/richtext'
import {useMutation, useQueryClient} from '@tanstack/react-query'

import {resolveRT} from '#/lib/api'
import {until} from '#/lib/async/until'
import {matchXrpcError} from '#/lib/xrpc-error'
import {updatePostShadow} from '#/state/cache/post-shadow'
import {useAppviewClient, usePdsClient} from '#/state/session'
import {app, com} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {withImageAltText, withViewImageAltText} from './util'

export class PostChangedError extends Error {
  constructor() {
    super('Post changed since the edit started')
  }
}

/**
 * The PDS saved the edit, but the AppView didn't accept it. The AppView only
 * accepts one edit, within the edit window, that changes nothing but the
 * text, facets, langs and alt text.
 */
export class EditNotAcceptedError extends Error {
  constructor() {
    super('The AppView did not accept the edit')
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
}

export function useEditPostMutation() {
  const pdsClient = usePdsClient()
  const appviewClient = useAppviewClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({post, richtext, langs, alts}: EditPostInput) => {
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
        const rt = await resolveRT(appviewClient, richtext)
        text = rt.text
        facets = rt.facets?.length ? rt.facets : undefined
      }

      const record: app.bsky.feed.post.Main = {
        ...original,
        text,
        facets,
        langs: langs.length ? langs : undefined,
        embed: withImageAltText(original.embed, alts),
      }
      if (!record.facets) delete record.facets
      if (!record.langs) delete record.langs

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
        /*
         * Put the original back, or the PDS and AppView disagree on the CID and
         * every later edit fails the swap check above. The same record gives
         * the same CID, so the AppView's copy matches again.
         */
        await pdsClient
          .call(com.atproto.repo.putRecord, {
            repo,
            collection,
            rkey,
            record: original,
            swapRecord: cid,
          })
          .catch(() => {})
        throw new EditNotAcceptedError()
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
