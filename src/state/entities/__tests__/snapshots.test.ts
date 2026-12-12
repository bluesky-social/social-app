import {QueryClient} from '@tanstack/react-query'

import {type app} from '#/lexicons'
import {getFetchedAt, stampFetchedAt} from '../fetchedAt'
import {getEntityStore, snapshotProfile} from '../index'
import {getPostSnapshot, getProfileSnapshot} from '../snapshots'

const URI = 'at://did:plc:alice/app.bsky.feed.post/1'
const QUOTE_URI = 'at://did:plc:bob/app.bsky.feed.post/2'

function postView(
  overrides: Partial<app.bsky.feed.defs.PostView> = {},
): app.bsky.feed.defs.PostView {
  return {
    uri: URI,
    cid: 'bafy',
    author: {did: 'did:plc:alice', handle: 'alice.test'},
    record: {},
    indexedAt: '2026-12-12T00:00:00.000Z',
    likeCount: 1,
    ...overrides,
  }
}

function quoting(quoted: {likeCount?: number}) {
  return postView({
    embed: {
      $type: 'app.bsky.embed.record#view',
      record: {
        $type: 'app.bsky.embed.record#viewRecord',
        uri: QUOTE_URI,
        cid: 'bafy',
        author: {did: 'did:plc:bob', handle: 'bob.test'},
        value: {},
        indexedAt: '2026-12-12T00:00:00.000Z',
        ...quoted,
      },
    },
  })
}

/** A real fetch, one second after the last: hand-written data has no age. */
let clock = 1_000
async function fetchInto(queryClient: QueryClient, key: string, data: object) {
  clock += 1_000
  const spy = jest.spyOn(Date, 'now').mockReturnValue(clock)
  try {
    await queryClient.fetchQuery({queryKey: [key], queryFn: () => data})
  } finally {
    spy.mockRestore()
  }
}

function setup() {
  const queryClient = new QueryClient()
  const {snapshots} = getEntityStore(queryClient)
  return {queryClient, snapshots}
}

describe('snapshots', () => {
  it('collects posts, quoted posts and profiles from any query', () => {
    const {queryClient, snapshots} = setup()
    queryClient.setQueryData(['anything'], {nested: [quoting({})]})

    expect(getPostSnapshot(snapshots, URI)?.uri).toBe(URI)
    expect(getPostSnapshot(snapshots, QUOTE_URI)?.uri).toBe(QUOTE_URI)
    expect(getProfileSnapshot(snapshots, 'bob.test')?.did).toBe('did:plc:bob')
  })

  it('keeps the newer copy', async () => {
    const {queryClient, snapshots} = setup()
    await fetchInto(queryClient, 'a', postView({likeCount: 1}))
    await fetchInto(queryClient, 'b', postView({likeCount: 5}))
    expect(getPostSnapshot(snapshots, URI)?.likeCount).toBe(5)

    const older = postView({likeCount: 2})
    stampFetchedAt(older, 0)
    snapshots.posts.put(URI, older)
    expect(getPostSnapshot(snapshots, URI)?.likeCount).toBe(5)
  })

  it('merges a newer partial copy over a complete one, keeping its age', () => {
    const {queryClient, snapshots} = setup()
    const full = postView({uri: QUOTE_URI, likeCount: 7})
    queryClient.setQueryData(['thread'], full)
    // a quote of it, fetched later, carries no counts
    queryClient.setQueryData(['feed'], quoting({}))

    const snapshot = getPostSnapshot(snapshots, QUOTE_URI)
    expect(snapshot?.likeCount).toBe(7)
    expect(getFetchedAt(snapshot!)).toBe(getFetchedAt(full))
  })

  it('evicts the least recently used entries', () => {
    const {snapshots} = setup()
    const table = snapshots.posts as unknown as {limit: number}
    table.limit = 2
    for (const n of [1, 2, 3]) {
      snapshots.posts.put(`at://x/app.bsky.feed.post/${n}`, postView())
    }
    expect(snapshots.posts.get('at://x/app.bsky.feed.post/1')).toBeUndefined()
    expect(snapshots.posts.get('at://x/app.bsky.feed.post/3')).toBeDefined()
  })

  it('fills gaps with profiles from outside queries without replacing fetched ones', async () => {
    const {queryClient, snapshots} = setup()
    snapshotProfile(queryClient, {did: 'did:plc:carol', handle: 'carol.test'})
    expect(getProfileSnapshot(snapshots, 'carol.test')?.did).toBe(
      'did:plc:carol',
    )

    await fetchInto(queryClient, 'profile', {
      did: 'did:plc:alice',
      handle: 'alice.test',
      displayName: 'Fetched',
    })
    snapshotProfile(queryClient, {
      did: 'did:plc:alice',
      handle: 'alice.test',
      displayName: 'From chat',
    })
    expect(getProfileSnapshot(snapshots, 'did:plc:alice')?.displayName).toBe(
      'Fetched',
    )
  })

  it('stops resolving a handle once its account moves to another', () => {
    const {queryClient, snapshots} = setup()
    queryClient.setQueryData(['a'], {did: 'did:plc:alice', handle: 'old.test'})
    queryClient.setQueryData(['b'], {did: 'did:plc:alice', handle: 'new.test'})

    expect(getProfileSnapshot(snapshots, 'old.test')).toBeUndefined()
    expect(getProfileSnapshot(snapshots, 'new.test')?.did).toBe('did:plc:alice')
  })
})
