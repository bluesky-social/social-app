import {
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import {act, renderHook, waitFor} from '@testing-library/react-native'

import {updatePostShadow} from '#/state/cache/post-shadow'
import {updateProfileShadow} from '#/state/cache/profile-shadow'
import {getEntityStore} from '#/state/entities'
import {usePostFeedQuery} from '#/state/queries/post-feed'
import {DEFAULT_LOGGED_OUT_PREFERENCES} from '#/state/queries/preferences/const'
import {type app} from '#/lexicons'

jest.unmock('multiformats/cid')
jest.mock('#/state/preferences/languages', () => ({
  useLanguagePrefs: () => ({contentLanguages: []}),
  getAppLanguageAsContentLanguage: () => '',
  getContentLanguages: () => [],
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => mockModerationOpts,
}))
jest.mock('#/state/queries/preferences', () => ({
  usePreferencesQuery: () => ({data: mockPreferences}),
}))
jest.mock('#/state/session', () => ({
  useAppviewClient: () => mockClient,
  useSession: () => ({hasSession: true}),
}))
jest.mock('#/view/com/posts/PostFeedErrorMessage', () => ({
  KnownError: {FeedSignedInOnly: 'FeedSignedInOnly'},
}))

const mockModerationOpts = {
  userDid: 'did:plc:viewer',
  prefs: DEFAULT_LOGGED_OUT_PREFERENCES.moderationPrefs,
  labelDefs: {},
}
const mockPreferences = {
  savedFeeds: [],
  interests: {tags: []},
  feedViewPrefs: {},
}
const mockClient = {call: jest.fn()}
const FEED = 'author|did:plc:author|posts_with_replies'
const LIKE = 'at://did:plc:viewer/app.bsky.feed.like/1'

function feedItem(author: string) {
  return {
    post: {
      $type: 'app.bsky.feed.defs#postView',
      uri: `at://did:plc:${author}/app.bsky.feed.post/1`,
      cid: 'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm',
      author: {did: `did:plc:${author}`, handle: `${author}.test`, labels: []},
      record: {
        $type: 'app.bsky.feed.post',
        text: 'A post',
        createdAt: '2026-12-12T00:00:00.000Z',
      },
      indexedAt: '2026-12-12T00:00:00.000Z',
      likeCount: 0,
      labels: [],
    },
  } as unknown as app.bsky.feed.defs.FeedViewPost
}

beforeAll(() => {
  notifyManager.setNotifyFunction(callback => act(callback))
})

function renderFeed() {
  mockClient.call.mockResolvedValue({
    cursor: undefined,
    feed: [feedItem('alice'), feedItem('bob')],
  })
  const queryClient = new QueryClient({
    defaultOptions: {queries: {retry: false, gcTime: Infinity}},
  })
  getEntityStore(queryClient)
  const wrapper = ({children}: {children: React.ReactNode}) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  const hook = renderHook(() => usePostFeedQuery(FEED), {wrapper})
  const slices = () =>
    hook.result.current.data?.pages.flatMap(page => page.slices) ?? []
  return {queryClient, slices, result: hook.result}
}

describe('usePostFeedQuery with the enhancer', () => {
  it('rebuilds only the slice whose post changed', async () => {
    const {queryClient, slices} = renderFeed()
    await waitFor(() => expect(slices()).toHaveLength(2))
    const [alice, bob] = slices()

    act(() => {
      updatePostShadow(queryClient, alice.items[0].uri, {likeUri: LIKE})
    })

    const [nextAlice, nextBob] = slices()
    expect(nextAlice).not.toBe(alice)
    expect(nextAlice.items[0].post.likeCount).toBe(1)
    expect(nextBob).toBe(bob)
  })

  it('keeps fetchNextPage stable when a like re-runs select', async () => {
    const {queryClient, slices, result} = renderFeed()
    await waitFor(() => expect(slices()).toHaveLength(2))
    const {fetchNextPage} = result.current

    act(() => {
      updatePostShadow(queryClient, slices()[0].items[0].uri, {likeUri: LIKE})
    })

    expect(slices()[0].items[0].post.likeCount).toBe(1)
    // PostFeed's renderItem depends on it; a new one re-renders every row
    expect(result.current.fetchNextPage).toBe(fetchNextPage)
  })

  it('filters out an author as soon as they are muted', async () => {
    const {queryClient, slices} = renderFeed()
    await waitFor(() => expect(slices()).toHaveLength(2))

    act(() => {
      updateProfileShadow(queryClient, 'did:plc:bob', {muted: true})
    })

    expect(slices().map(slice => slice.items[0].post.author.did)).toEqual([
      'did:plc:alice',
    ])
  })
})
