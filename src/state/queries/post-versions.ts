import {AtUri, type HandleString} from '@atproto/syntax'
import {useQuery} from '@tanstack/react-query'

import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {useAppviewClient} from '#/state/session'
import {app, com} from '#/lexicons'

const postVersionsQueryKeyRoot = 'post-versions'

export const createPostVersionsQueryKey = (args: {uri: string}) =>
  createQueryKey(postVersionsQueryKeyRoot, args)

/**
 * Edit history of a post, newest version first. The current version is
 * included, so a post that was never edited returns a single version.
 */
export function usePostVersionsQuery({uri}: {uri: string | undefined}) {
  const client = useAppviewClient()
  return useQuery({
    queryKey: createPostVersionsQueryKey({uri: uri ?? ''}),
    async queryFn() {
      if (!uri) throw new Error('[unreachable] No URI provided')

      // Post routes carry a handle or a DID, but the AppView needs a DID.
      const urip = new AtUri(uri)
      if (!urip.host.startsWith('did:')) {
        const {did} = await client.call(com.atproto.identity.resolveHandle, {
          handle: urip.host as HandleString,
        })
        urip.host = did
      }

      return await client.call(app.bsky.feed.getPostVersions, {
        uri: urip.toString(),
      })
    },
    staleTime: STALE.MINUTES.ONE,
    enabled: !!uri,
  })
}
