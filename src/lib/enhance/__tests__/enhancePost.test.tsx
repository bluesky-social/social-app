import {
  type InfiniteData,
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
} from '@tanstack/react-query'
import {act, renderHook, waitFor} from '@testing-library/react-native'

import {useEnhancer} from '#/lib/enhance'
import {type EnhanceActions, EnhanceActionsContext} from '#/lib/enhance/actions'
import {updatePostShadow} from '#/state/cache/post-shadow'
import {updateProfileShadow} from '#/state/cache/profile-shadow'
import {getEntityStore} from '#/state/entities'
import {type app} from '#/lexicons'

jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))

const actions = {
  likePost: jest.fn(() => Promise.resolve('at://like')),
} as unknown as EnhanceActions

const LIKE = 'at://did:plc:me/app.bsky.feed.like/1'

function postView(n: number, author = 'alice'): app.bsky.feed.defs.PostView {
  return {
    uri: `at://did:plc:${author}/app.bsky.feed.post/${n}`,
    cid: 'bafy',
    author: {did: `did:plc:${author}`, handle: `${author}.test`, viewer: {}},
    record: {},
    indexedAt: '2026-12-12T00:00:00.000Z',
    likeCount: 0,
    viewer: {},
  }
}

type Page = {posts: app.bsky.feed.defs.PostView[]; cursor?: string}

function setup(pages: Page[]) {
  const queryClient = new QueryClient()
  getEntityStore(queryClient)
  queryClient.setQueryData<InfiniteData<Page>>(['quotes'], {
    pages,
    pageParams: pages.map((_, i) => i),
  })
  const wrapper = ({children}: {children: React.ReactNode}) => (
    <QueryClientProvider client={queryClient}>
      <EnhanceActionsContext value={actions}>{children}</EnhanceActionsContext>
    </QueryClientProvider>
  )
  const hook = renderHook(
    () => {
      const enhance = useEnhancer()
      return useInfiniteQuery({
        queryKey: ['quotes'],
        queryFn: () => pages[0],
        initialPageParam: 0,
        getNextPageParam: () => undefined,
        staleTime: Infinity,
        select: enhance.paginated.posts,
      })
    },
    {wrapper},
  )
  return {queryClient, ...hook}
}

describe('enhance.paginated.posts', () => {
  it('flattens pages and re-selects only the post that changed', async () => {
    const {queryClient, result} = setup([
      {posts: [postView(1)]},
      {posts: [postView(2, 'bob')]},
    ])
    await waitFor(() => expect(result.current.data).toHaveLength(2))
    const [first, second] = result.current.data!

    act(() => {
      updatePostShadow(queryClient, first.uri, {likeUri: LIKE})
    })

    const [nextFirst, nextSecond] = result.current.data!
    expect(nextFirst).not.toBe(first)
    expect(nextFirst.viewer?.like).toBe(LIKE)
    expect(nextFirst.likeCount).toBe(1)
    expect(nextSecond).toBe(second)
  })

  it("updates a post when its author's shadow changes", async () => {
    const {queryClient, result} = setup([{posts: [postView(1)]}])
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    const [before] = result.current.data!

    act(() => {
      updateProfileShadow(queryClient, 'did:plc:alice', {muted: true})
    })

    const [after] = result.current.data!
    expect(after).not.toBe(before)
    expect(after.author.viewer?.muted).toBe(true)
  })

  it('drops posts the viewer deleted', async () => {
    const {queryClient, result} = setup([{posts: [postView(1), postView(2)]}])
    await waitFor(() => expect(result.current.data).toHaveLength(2))

    act(() => {
      updatePostShadow(queryClient, postView(1).uri, {isDeleted: true})
    })

    expect(result.current.data!.map(p => p.uri)).toEqual([postView(2).uri])
  })

  it('exposes actions', async () => {
    const {result} = setup([{posts: [postView(1)]}])
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    const [post] = result.current.data!

    const spread = {...post}
    expect(spread.author.did).toBe(post.author.did)
    // @ts-expect-error spreading drops the methods, and the type agrees
    expect(spread.like).toBeUndefined()

    await post.like({logContext: 'Post'})
    expect(actions.likePost).toHaveBeenCalledWith(
      expect.objectContaining({uri: postView(1).uri}),
      {logContext: 'Post'},
    )
  })
})
