import {Activity, useLayoutEffect} from 'react'
import {Text} from 'react-native'
import {QueryClient} from '@tanstack/react-query'
import {act, render} from '@testing-library/react-native'

import type * as PostShadowModule from '#/state/cache/post-shadow'
import type * as ProfileShadowModule from '#/state/cache/profile-shadow'
import {type app} from '#/lexicons'

/*
 * The real cache walkers import most of the app. Stub them all to yield from
 * these lists, then require the shadow modules so they pick up the stubs.
 */
const cachedPosts: app.bsky.feed.defs.PostView[] = []
const cachedProfiles: app.bsky.actor.defs.ProfileViewBasic[] = []
const walkers = {
  *findAllPostsInQueryData(_qc: unknown, uri: string) {
    yield* cachedPosts.filter(post => post.uri === uri)
  },
  *findAllProfilesInQueryData(_qc: unknown, did: string) {
    yield* cachedProfiles.filter(profile => profile.did === did)
  },
}
for (const path of [
  '#/screens/Atmosphere/ActivityList/useActivityListQuery',
  '#/screens/Atmosphere/ActivityTab/data/useActivityFeedQuery',
  '#/screens/Atmosphere/ActivityTab/data/useRecommendedPublicationsQuery',
  '#/state/queries/activity-subscriptions',
  '#/state/queries/actor-search',
  '#/state/queries/bookmarks/useBookmarksQuery',
  '#/state/queries/explore-feed-previews',
  '#/state/queries/find-contacts',
  '#/state/queries/known-followers',
  '#/state/queries/list-members',
  '#/state/queries/messages/conversation',
  '#/state/queries/messages/list-conversation-requests',
  '#/state/queries/messages/list-conversations',
  '#/state/queries/messages/list-convo-members',
  '#/state/queries/my-blocked-accounts',
  '#/state/queries/my-muted-accounts',
  '#/state/queries/notifications/grouped',
  '#/state/queries/post-feed',
  '#/state/queries/post-liked-by',
  '#/state/queries/post-quotes',
  '#/state/queries/post-reposted-by',
  '#/state/queries/profile',
  '#/state/queries/profile-followers',
  '#/state/queries/profile-follows',
  '#/state/queries/search-posts-v2',
  '#/state/queries/suggested-follows',
  '#/state/queries/trending/useGetSuggestedOnboardingUsersQuery',
  '#/state/queries/trending/useGetSuggestedUsersForDiscoverQuery',
  '#/state/queries/trending/useGetSuggestedUsersForExploreQuery',
  '#/state/queries/trending/useGetSuggestedUsersForSeeMoreQuery',
  '#/state/queries/usePostThread/queryCache',
]) {
  jest.doMock(path, () => walkers)
}

const {updatePostShadow, usePostShadow} =
  require('#/state/cache/post-shadow') as typeof PostShadowModule
const {updateProfileShadow, useProfileShadow, useApplyProfileShadow} =
  require('#/state/cache/profile-shadow') as typeof ProfileShadowModule

const queryClient = new QueryClient()
const LIKE = 'at://did:plc:me/app.bsky.feed.like/3klike'
const FOLLOW = 'at://did:plc:me/app.bsky.graph.follow/3kfollow'

let count = 0
function makePost(cid = 'cid') {
  const post = {
    $type: 'app.bsky.feed.defs#postView',
    uri: `at://did:plc:alice/app.bsky.feed.post/3kpost${count++}`,
    cid,
    author: {did: 'did:plc:alice', handle: 'alice.test'},
    record: {$type: 'app.bsky.feed.post', text: 'hi', createdAt: ''},
    indexedAt: '',
    likeCount: 0,
    viewer: {},
  } as unknown as app.bsky.feed.defs.PostView
  cachedPosts.push(post)
  return post
}
function makeProfile() {
  const profile = {
    did: `did:plc:bob${count++}`,
    handle: 'bob.test',
    viewer: {},
  } as unknown as app.bsky.actor.defs.ProfileViewBasic
  cachedProfiles.push(profile)
  return profile
}

function PostReader({post}: {post: app.bsky.feed.defs.PostView}) {
  const shadowed = usePostShadow(post)
  if (typeof shadowed === 'symbol') return <Text testID="like">deleted</Text>
  return (
    <>
      <Text testID="like">{shadowed.viewer?.like ?? 'none'}</Text>
      <Text testID="bookmarked">{String(!!shadowed.viewer?.bookmarked)}</Text>
    </>
  )
}

function ProfileReader({
  profile,
}: {
  profile: app.bsky.actor.defs.ProfileViewBasic
}) {
  const shadowed = useProfileShadow(profile)
  return <Text testID="following">{shadowed.viewer?.following ?? 'none'}</Text>
}

/**
 * Writes after the reader's commit but before its passive effects run, like
 * a sibling's layout effect or a task that runs before a non-sync render's
 * passive effects.
 */
function LayoutWriter({post}: {post: app.bsky.feed.defs.PostView}) {
  useLayoutEffect(() => {
    updatePostShadow(queryClient, post.uri, {likeUri: LIKE})
  }, [post])
  return null
}

function text(screen: ReturnType<typeof render>, testID: string) {
  return screen.getByTestId(testID, {includeHiddenElements: true}).props
    .children
}

describe('usePostShadow', () => {
  it('sees a write between render and subscribing', () => {
    const post = makePost()
    const screen = render(
      <>
        <PostReader post={post} />
        <LayoutWriter post={post} />
      </>,
    )
    expect(text(screen, 'like')).toBe(LIKE)
  })

  it("does not merge the old object's shadow after a refetch", () => {
    const oldPost = makePost('old')
    const screen = render(<PostReader post={oldPost} />)
    act(() => {
      updatePostShadow(queryClient, oldPost.uri, {bookmarked: true})
    })
    expect(text(screen, 'bookmarked')).toBe('true')

    /*
     * A refetch replaces the object (the server already shows the
     * un-bookmark), while the old object stays cached elsewhere, e.g. the
     * feed post a thread placeholder was made from.
     */
    const newPost = {...oldPost, cid: 'new', viewer: {bookmarked: false}}
    cachedPosts.push(newPost)
    screen.rerender(
      <>
        <PostReader post={newPost} />
        <LayoutWriter post={newPost} />
      </>,
    )
    expect(text(screen, 'like')).toBe(LIKE)
    expect(text(screen, 'bookmarked')).toBe('false')
  })

  it('sees a write made while hidden under <Activity>', () => {
    const post = makePost()
    const tree = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PostReader post={post} />
      </Activity>
    )
    const screen = render(tree('visible'))
    screen.rerender(tree('hidden'))
    act(() => {
      updatePostShadow(queryClient, post.uri, {likeUri: LIKE})
    })
    screen.rerender(tree('visible'))
    expect(text(screen, 'like')).toBe(LIKE)
  })
})

describe('useProfileShadow', () => {
  it('sees a write made while hidden under <Activity>', () => {
    const profile = makeProfile()
    const tree = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <ProfileReader profile={profile} />
      </Activity>
    )
    const screen = render(tree('visible'))
    screen.rerender(tree('hidden'))
    act(() => {
      updateProfileShadow(queryClient, profile.did, {followingUri: FOLLOW})
    })
    screen.rerender(tree('visible'))
    expect(text(screen, 'following')).toBe(FOLLOW)
  })
})

describe('useApplyProfileShadow', () => {
  it('returns a new function after a write made while hidden', () => {
    const profile = makeProfile()
    const seen: unknown[] = []
    function Applier() {
      seen.push(useApplyProfileShadow())
      return null
    }
    const tree = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Applier />
      </Activity>
    )
    const screen = render(tree('visible'))
    const before = seen.at(-1)
    screen.rerender(tree('hidden'))
    act(() => {
      updateProfileShadow(queryClient, profile.did, {followingUri: FOLLOW})
    })
    screen.rerender(tree('visible'))
    const after = seen.at(-1) as (p: typeof profile) => typeof profile
    expect(after).not.toBe(before)
    expect(after(profile).viewer?.following).toBe(FOLLOW)
  })
})
