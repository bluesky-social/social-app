import {dehydrate, hydrate, QueryClient} from '@tanstack/react-query'

import {getFetchedAt, stampFetchedAt, trackFetchedAt} from '../fetchedAt'
import {
  APPVIEW_LAG_GRACE_MS,
  PENDING,
  resolveShadow,
  ShadowTable,
} from '../ShadowTable'

type TestShadow = {likeUri: string | undefined; pinned: boolean}

const WRITE_AT = 1_000_000

function snapshotFetchedAt(at: number) {
  const base = {uri: 'at://post'}
  stampFetchedAt(base, at)
  return base
}

describe('ShadowTable', () => {
  it('merges writes and notifies listeners for that key only', () => {
    const table = new ShadowTable<TestShadow>()
    const onPost = jest.fn()
    const onOther = jest.fn()
    const onAll = jest.fn()
    table.subscribe('at://post', onPost)
    table.subscribe('at://other', onOther)
    table.subscribeAll(onAll)

    table.update('at://post', {likeUri: 'at://like'}, WRITE_AT)
    table.update('at://post', {pinned: true}, WRITE_AT + 5)

    expect(table.get('at://post')).toEqual({
      value: {likeUri: 'at://like', pinned: true},
      writtenAt: {likeUri: WRITE_AT, pinned: WRITE_AT + 5},
    })
    expect(onPost).toHaveBeenCalledTimes(2)
    expect(onPost).toHaveBeenLastCalledWith('at://post', {pinned: true})
    expect(onOther).not.toHaveBeenCalled()
    expect(onAll).toHaveBeenCalledTimes(2)
  })

  it('replaces the entry on every write so it can serve as a snapshot', () => {
    const table = new ShadowTable<TestShadow>()
    table.update('at://post', {pinned: true}, WRITE_AT)
    const first = table.get('at://post')
    table.update('at://post', {pinned: true}, WRITE_AT)
    expect(table.get('at://post')).not.toBe(first)
  })

  it('stops notifying after unsubscribe', () => {
    const table = new ShadowTable<TestShadow>()
    const listener = jest.fn()
    const unsubscribe = table.subscribe('at://post', listener)
    unsubscribe()
    table.update('at://post', {pinned: true})
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('resolveShadow', () => {
  const table = new ShadowTable<TestShadow>()
  table.update('at://post', {likeUri: 'at://like', pinned: true}, WRITE_AT)
  const entry = table.get('at://post')

  it('returns undefined without an entry', () => {
    expect(resolveShadow(undefined, {})).toBeUndefined()
  })

  it('applies to snapshots of unknown age', () => {
    expect(resolveShadow(entry, {uri: 'at://post'})).toEqual(entry?.value)
  })

  it('applies to snapshots fetched before the write', () => {
    expect(resolveShadow(entry, snapshotFetchedAt(WRITE_AT - 1))).toEqual(
      entry?.value,
    )
  })

  it('applies to snapshots fetched while the AppView may still lag', () => {
    expect(
      resolveShadow(entry, snapshotFetchedAt(WRITE_AT + APPVIEW_LAG_GRACE_MS)),
    ).toEqual(entry?.value)
  })

  it('lets snapshots fetched after the grace period win', () => {
    expect(
      resolveShadow(
        entry,
        snapshotFetchedAt(WRITE_AT + APPVIEW_LAG_GRACE_MS + 1),
      ),
    ).toBeUndefined()
  })

  it('releases each field on its own write time', () => {
    const t = new ShadowTable<TestShadow>()
    t.update('at://post', {pinned: true}, WRITE_AT)
    t.update('at://post', {likeUri: 'at://like'}, WRITE_AT + 60_000)
    expect(
      resolveShadow(
        t.get('at://post'),
        snapshotFetchedAt(WRITE_AT + APPVIEW_LAG_GRACE_MS + 1),
      ),
    ).toEqual({likeUri: 'at://like'})
  })

  it('never releases a pending write', () => {
    const t = new ShadowTable<TestShadow>()
    t.update('at://post', {likeUri: PENDING}, WRITE_AT)
    expect(
      resolveShadow(t.get('at://post'), snapshotFetchedAt(WRITE_AT * 2)),
    ).toEqual({likeUri: PENDING})
  })
})

describe('fetchedAt', () => {
  it('stamps nested objects and skips subtrees stamped earlier', () => {
    const oldPage = {posts: [{uri: 'a'}]}
    stampFetchedAt(oldPage, 1)
    const newPage = {posts: [{uri: 'b'}]}
    stampFetchedAt({pages: [oldPage, newPage]}, 2)

    expect(getFetchedAt(oldPage.posts[0])).toBe(1)
    expect(getFetchedAt(newPage.posts[0])).toBe(2)
  })

  it('stamps query results with when the request started', async () => {
    let now = 1000
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => now)
    const queryClient = new QueryClient()
    trackFetchedAt(queryClient)
    const post = {uri: 'at://post', author: {did: 'did:plc:a'}}
    await queryClient.fetchQuery({
      queryKey: ['feed'],
      queryFn: () => {
        now = 2000
        return {posts: [post]}
      },
    })
    spy.mockRestore()
    expect(getFetchedAt(post)).toBe(1000)
    expect(getFetchedAt(post.author)).toBe(1000)
  })

  it('stamps responses with when the request started, not when it landed', async () => {
    jest.useFakeTimers({now: 1_000})
    try {
      const queryClient = new QueryClient()
      trackFetchedAt(queryClient)
      const post = {uri: 'at://post'}
      const fetching = queryClient.fetchQuery({
        queryKey: ['slow'],
        queryFn: () =>
          new Promise<{posts: object[]}>(resolve =>
            setTimeout(() => resolve({posts: [post]}), 60_000),
          ),
      })
      await jest.advanceTimersByTimeAsync(60_000)
      await fetching
      expect(getFetchedAt(post)).toBe(1_000)
    } finally {
      jest.useRealTimers()
    }
  })

  it('stamps hydrated data with its original fetch time', () => {
    const source = new QueryClient()
    source.setQueryData(
      ['persisted'],
      {posts: [{uri: 'at://post'}]},
      {
        updatedAt: 42,
      },
    )
    const dehydrated = JSON.parse(JSON.stringify(dehydrate(source)))

    const queryClient = new QueryClient()
    trackFetchedAt(queryClient)
    hydrate(queryClient, dehydrated)
    const data = queryClient.getQueryData<{posts: object[]}>(['persisted'])!
    expect(getFetchedAt(data.posts[0])).toBe(42)
  })

  it('stamps hand-written updates with the last fetch, not now', async () => {
    let now = 1_000
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => now)
    try {
      const queryClient = new QueryClient()
      trackFetchedAt(queryClient)
      await queryClient.fetchQuery({
        queryKey: ['feed'],
        queryFn: () => ({posts: [{uri: 'at://post', likeCount: 1}]}),
      })

      now = 60_000
      queryClient.setQueryData<{posts: {uri: string; likeCount: number}[]}>(
        ['feed'],
        data => ({posts: data!.posts.map(post => ({...post, likeCount: 2}))}),
      )
      const data = queryClient.getQueryData<{posts: object[]}>(['feed'])!
      expect(getFetchedAt(data.posts[0])).toBe(1_000)
    } finally {
      spy.mockRestore()
    }
  })

  it('stamps hand-written data in a never-fetched query as oldest', () => {
    const queryClient = new QueryClient()
    trackFetchedAt(queryClient)
    const post = {uri: 'at://post'}
    queryClient.setQueryData(['precached'], {post})
    expect(getFetchedAt(post)).toBe(0)
  })
})
