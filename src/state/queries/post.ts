import {useCallback} from 'react'
import {type Client} from '@atproto/lex'
import {AtUri, type AtUriString, type HandleString} from '@atproto/syntax'
import {
  deleteLike,
  deletePost,
  deleteRepost,
  like as likeRecord,
  repost as repostRecord,
} from '@bsky/sdk'
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query'

import {useToggleMutationQueue} from '#/lib/hooks/useToggleMutationQueue'
import {updatePostShadow} from '#/state/cache/post-shadow'
import {type Shadow} from '#/state/cache/types'
import {useEntityStore} from '#/state/entities'
import {getPostSnapshot} from '#/state/entities/snapshots'
import {useAppviewClient, usePdsClient, useSession} from '#/state/session'
import * as userActionHistory from '#/state/userActionHistory'
import {useAnalytics} from '#/analytics'
import {type Metrics, toClout} from '#/analytics/metrics'
import {app, com} from '#/lexicons'
import {useIsThreadMuted, useSetThreadMute} from '../cache/thread-mutes'
import {findProfileQueryData} from './profile'

const RQKEY_ROOT = 'post'
export const RQKEY = (postUri: string) => [RQKEY_ROOT, postUri]

export function usePostQuery(uri: string | undefined) {
  const client = useAppviewClient()
  const store = useEntityStore()
  return useQuery<app.bsky.feed.defs.PostView>({
    queryKey: RQKEY(uri || ''),
    queryFn: async () => {
      if (!uri) throw new Error('[unreachable] No URI provided')

      const post = await fetchPost(client, uri)
      if (post) {
        return post
      }

      throw new Error('No data')
    },
    placeholderData: () =>
      uri ? getPostSnapshot(store.snapshots, uri) : undefined,
    enabled: !!uri,
  })
}

/**
 * Read one post by AT-URI, resolving a handle authority first when the URI
 * carries one.
 *
 * The appview response is asserted to the generated view at this single
 * boundary rather than at every consumer.
 */
async function fetchPost(
  client: Client,
  uri: string,
): Promise<app.bsky.feed.defs.PostView | undefined> {
  const urip = new AtUri(uri)

  if (!urip.host.startsWith('did:')) {
    const data = await client.call(com.atproto.identity.resolveHandle, {
      handle: urip.host as HandleString,
    })
    urip.host = data.did
  }

  const data = await client.call(app.bsky.feed.getPosts, {
    uris: [urip.toString()],
  })
  return data.posts[0]
}

export function useGetPost() {
  const queryClient = useQueryClient()
  const client = useAppviewClient()
  return useCallback(
    async ({uri}: {uri: string}) => {
      return queryClient.fetchQuery({
        queryKey: RQKEY(uri || ''),
        async queryFn() {
          const post = await fetchPost(client, uri)
          if (post) {
            return post
          }

          throw new Error('useGetPost: post not found')
        },
      })
    },
    [queryClient, client],
  )
}

export function useGetPosts() {
  const queryClient = useQueryClient()
  const client = useAppviewClient()
  return useCallback(
    async ({uris}: {uris: string[]}) => {
      return queryClient.fetchQuery({
        queryKey: RQKEY(uris.join(',') || ''),
        async queryFn() {
          const data = await client.call(app.bsky.feed.getPosts, {
            uris: uris as AtUriString[],
          })
          // See the note on `fetchPost` about the view shapes.
          return data.posts
        },
      })
    },
    [queryClient, client],
  )
}

/**
 * Everything the like and repost actions need from React context, gathered
 * once so the actions themselves are plain functions that non-hook callers
 * (e.g. enhanced posts) can use too.
 */
export function usePostActionContext() {
  return {
    queryClient: useQueryClient(),
    store: useEntityStore(),
    pdsClient: usePdsClient(),
    ax: useAnalytics(),
    currentAccount: useSession().currentAccount,
  }
}

export type PostActionContext = ReturnType<typeof usePostActionContext>

export type PostToggleOptions = {
  logContext: Metrics['post:like']['logContext']
  feedDescriptor?: string
  /** The repost the post was shown through, credited with the like/repost. */
  via?: {uri: string; cid: string}
}

export function likePost(
  ctx: PostActionContext,
  post: app.bsky.feed.defs.PostView,
  options: PostToggleOptions,
) {
  updatePostShadow(ctx.queryClient, post.uri, {likeUri: 'pending'})
  return toggleLike(ctx, post, true, options)
}

export function unlikePost(
  ctx: PostActionContext,
  post: app.bsky.feed.defs.PostView,
  options: PostToggleOptions,
) {
  updatePostShadow(ctx.queryClient, post.uri, {likeUri: undefined})
  return toggleLike(ctx, post, false, options)
}

function toggleLike(
  ctx: PostActionContext,
  post: app.bsky.feed.defs.PostView,
  shouldLike: boolean,
  {logContext, feedDescriptor, via}: PostToggleOptions,
) {
  const {queryClient, pdsClient, ax, currentAccount} = ctx
  const {uri, cid, author} = post
  return ctx.store
    .queue<AtUriString | 'pending' | undefined>(`like:${uri}`)
    .toggle(shouldLike, {
      serverState: post.viewer?.like,
      run: async (prevLikeUri, like) => {
        if (like) {
          const ownProfile = currentAccount
            ? findProfileQueryData(queryClient, currentAccount.did)
            : undefined
          ax.metric('post:like', {
            uri,
            authorDid: author.did,
            logContext,
            doesPosterFollowLiker: author.viewer
              ? Boolean(author.viewer.followedBy)
              : undefined,
            doesLikerFollowPoster: author.viewer
              ? Boolean(author.viewer.following)
              : undefined,
            likerClout: toClout(ownProfile?.followersCount),
            postClout:
              post.likeCount != null &&
              post.repostCount != null &&
              post.replyCount != null
                ? toClout(post.likeCount + post.repostCount + post.replyCount)
                : undefined,
            feedDescriptor,
          })
          const {uri: likeUri} = await pdsClient.call(likeRecord, {
            uri,
            cid,
            via: toStrongRef(via),
          })
          userActionHistory.like([uri])
          return likeUri
        }
        if (prevLikeUri && prevLikeUri !== 'pending') {
          ax.metric('post:unlike', {
            uri,
            authorDid: author.did,
            logContext,
            feedDescriptor,
          })
          await pdsClient.call(deleteLike, prevLikeUri)
          userActionHistory.unlike([uri])
        }
        return undefined
      },
      onSettled: likeUri => {
        updatePostShadow(queryClient, uri, {likeUri})
      },
    })
}

export function repostPost(
  ctx: PostActionContext,
  post: app.bsky.feed.defs.PostView,
  options: PostToggleOptions,
) {
  updatePostShadow(ctx.queryClient, post.uri, {repostUri: 'pending'})
  return toggleRepost(ctx, post, true, options)
}

export function unrepostPost(
  ctx: PostActionContext,
  post: app.bsky.feed.defs.PostView,
  options: PostToggleOptions,
) {
  updatePostShadow(ctx.queryClient, post.uri, {repostUri: undefined})
  return toggleRepost(ctx, post, false, options)
}

function toggleRepost(
  ctx: PostActionContext,
  post: app.bsky.feed.defs.PostView,
  shouldRepost: boolean,
  {logContext, feedDescriptor, via}: PostToggleOptions,
) {
  const {queryClient, pdsClient, ax} = ctx
  const {uri, cid, author} = post
  return ctx.store
    .queue<AtUriString | 'pending' | undefined>(`repost:${uri}`)
    .toggle(shouldRepost, {
      serverState: post.viewer?.repost,
      run: async (prevRepostUri, doRepost) => {
        if (doRepost) {
          ax.metric('post:repost', {
            uri,
            authorDid: author.did,
            logContext,
            feedDescriptor,
          })
          const {uri: repostUri} = await pdsClient.call(repostRecord, {
            uri,
            cid,
            via: toStrongRef(via),
          })
          return repostUri
        }
        if (prevRepostUri && prevRepostUri !== 'pending') {
          ax.metric('post:unrepost', {
            uri,
            authorDid: author.did,
            logContext,
            feedDescriptor,
          })
          await pdsClient.call(deleteRepost, prevRepostUri)
        }
        return undefined
      },
      onSettled: repostUri => {
        updatePostShadow(queryClient, uri, {repostUri})
      },
    })
}

function toStrongRef(ref: {uri: string; cid: string} | undefined) {
  return ref ? {uri: ref.uri as AtUriString, cid: ref.cid} : undefined
}

/** @deprecated Use `post.like()` / `post.unlike()` on an `EnhancedPost`. */
export function usePostLikeMutationQueue(
  post: Shadow<app.bsky.feed.defs.PostView>,
  viaRepost: {uri: string; cid: string} | undefined,
  feedDescriptor: string | undefined,
  logContext: Metrics['post:like']['logContext'],
) {
  const ctx = usePostActionContext()
  const options = {logContext, feedDescriptor, via: viaRepost}
  return [
    () => likePost(ctx, post, options),
    () => unlikePost(ctx, post, options),
  ] as const
}

/** @deprecated Use `post.repost()` / `post.unrepost()` on an `EnhancedPost`. */
export function usePostRepostMutationQueue(
  post: Shadow<app.bsky.feed.defs.PostView>,
  viaRepost: {uri: string; cid: string} | undefined,
  feedDescriptor: string | undefined,
  logContext: Metrics['post:repost']['logContext'],
) {
  const ctx = usePostActionContext()
  const options = {logContext, feedDescriptor, via: viaRepost}
  return [
    () => repostPost(ctx, post, options),
    () => unrepostPost(ctx, post, options),
  ] as const
}

export function usePostDeleteMutation() {
  const queryClient = useQueryClient()
  const pdsClient = usePdsClient()
  return useMutation<void, Error, {uri: string}>({
    mutationFn: async ({uri}) => {
      await pdsClient.call(deletePost, uri as AtUriString)
    },
    onSuccess(_, variables) {
      updatePostShadow(queryClient, variables.uri, {isDeleted: true})
    },
  })
}

export function useThreadMuteMutationQueue(
  post: Shadow<app.bsky.feed.defs.PostView>,
  rootUri: string,
) {
  const threadMuteMutation = useThreadMuteMutation()
  const threadUnmuteMutation = useThreadUnmuteMutation()
  const isThreadMuted = useIsThreadMuted(rootUri, post.viewer?.threadMuted)
  const setThreadMute = useSetThreadMute()

  const queueToggle = useToggleMutationQueue<boolean>({
    initialState: isThreadMuted,
    runMutation: async (_prev, shouldMute) => {
      if (shouldMute) {
        await threadMuteMutation.mutateAsync({
          uri: rootUri,
        })
        return true
      } else {
        await threadUnmuteMutation.mutateAsync({
          uri: rootUri,
        })
        return false
      }
    },
    onSuccess(finalIsMuted) {
      // finalize
      setThreadMute(rootUri, finalIsMuted)
    },
  })

  const queueMuteThread = useCallback(() => {
    // optimistically update
    setThreadMute(rootUri, true)
    return queueToggle(true)
  }, [setThreadMute, rootUri, queueToggle])

  const queueUnmuteThread = useCallback(() => {
    // optimistically update
    setThreadMute(rootUri, false)
    return queueToggle(false)
  }, [rootUri, setThreadMute, queueToggle])

  return [isThreadMuted, queueMuteThread, queueUnmuteThread] as const
}

function useThreadMuteMutation() {
  const appviewClient = useAppviewClient()
  return useMutation<
    {},
    Error,
    {uri: string} // the root post's uri
  >({
    mutationFn: async ({uri}) => {
      await appviewClient.call(app.bsky.graph.muteThread, {
        root: uri as AtUriString,
      })
      return {}
    },
  })
}

function useThreadUnmuteMutation() {
  const appviewClient = useAppviewClient()
  return useMutation<{}, Error, {uri: string}>({
    mutationFn: async ({uri}) => {
      await appviewClient.call(app.bsky.graph.unmuteThread, {
        root: uri as AtUriString,
      })
      return {}
    },
  })
}
