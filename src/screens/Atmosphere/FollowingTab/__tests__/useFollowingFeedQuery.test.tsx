import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {renderHook, waitFor} from '@testing-library/react-native'

import {
  article,
  debbie,
  gallery,
  item,
  label,
  livestream,
  manton,
  moderationOpts as mockModerationOpts,
  NSID,
  page,
  paul,
  recordUri,
} from '#/screens/Atmosphere/activity/__tests__/fixtures'
import {app} from '#/lexicons'
import {
  findAllProfilesInQueryData,
  useFollowingFeedQuery,
} from '../useFollowingFeedQuery'

const mockCall = jest.fn()
jest.mock('#/state/session', () => ({
  useAppviewClient: () => ({call: mockCall}),
  useSession: () => ({currentAccount: {did: 'did:plc:viewer'}}),
}))
jest.mock('#/state/cache/profile-shadow', () => ({
  useApplyProfileShadow: () => (profile: unknown) => profile,
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => mockModerationOpts,
}))
jest.mock('#/screens/Atmosphere/activity/components/LivestreamCard', () => ({
  isLive: () => true,
}))
jest.mock('#/env', () => ({IS_WEB: false}))
jest.mock('#/storage', () => ({device: {get: jest.fn()}}))

const timeline = app.bsky.unspecced.getAtmosphereTimelineV2

const documentEntry = item({
  actor: debbie,
  collection: NSID.document,
  view: article(),
  rkey: 'doc',
})
const hiddenEntry = item({
  actor: debbie,
  collection: NSID.document,
  view: article('hidden.leaflet.pub', {labels: [label('!hide')]}),
  rkey: 'hidden',
})
const galleryEntry = item({
  actor: manton,
  collection: NSID.gallery,
  view: gallery(),
  rkey: 'gallery',
})
const livestreamEntry = item({
  actor: paul,
  collection: NSID.livestream,
  view: livestream({active: true, endedAt: undefined}),
  rkey: 'live',
})

let queryClient: QueryClient

function wrapper({children}: {children: React.ReactNode}) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

function respondWith(pages: {feed: unknown[]; cursor?: string}[]) {
  mockCall.mockImplementation((endpoint, params: {cursor?: string}) => {
    if (endpoint !== timeline) {
      return Promise.reject(new Error('unexpected endpoint'))
    }
    const index = params.cursor ? Number(params.cursor) : 0
    const {feed, cursor} = pages[index]
    return Promise.resolve({
      ...page(feed as Parameters<typeof page>[0]),
      cursor,
    })
  })
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: {queries: {retry: false, gcTime: Infinity}},
  })
  mockCall.mockReset()
})

it('only requests the timeline, never recommendations', async () => {
  respondWith([{feed: [documentEntry], cursor: '1'}, {feed: [galleryEntry]}])
  const {result} = renderHook(() => useFollowingFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  void result.current.fetchNextPage()
  await waitFor(() => expect(result.current.data?.pages).toHaveLength(2))

  expect(mockCall).toHaveBeenCalledTimes(2)
  for (const [endpoint] of mockCall.mock.calls) {
    expect(endpoint).toBe(timeline)
  }
  expect(mockCall).not.toHaveBeenCalledWith(
    app.bsky.unspecced.getAtmosphereRecommendedActivity,
    expect.anything(),
    expect.anything(),
  )
  expect(mockCall).toHaveBeenLastCalledWith(
    timeline,
    {cursor: '1'},
    expect.anything(),
  )
})

it('pages hold only timeline rows, one array per page', async () => {
  respondWith([{feed: [documentEntry], cursor: '1'}, {feed: [galleryEntry]}])
  const {result} = renderHook(() => useFollowingFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  void result.current.fetchNextPage()
  await waitFor(() => expect(result.current.data?.pages).toHaveLength(2))

  const pages = result.current.data!.pages
  expect(pages.map(rows => rows.map(row => row.key))).toEqual([
    [recordUri(debbie, NSID.document, 'doc')],
    [recordUri(manton, NSID.gallery, 'gallery')],
  ])
  expect(pages.flat().every(row => row.kind === 'card')).toBe(true)
  expect(result.current.data).not.toHaveProperty('recommendations')
})

it('moves livestream cards out of the pages and into livestreams', async () => {
  respondWith([{feed: [livestreamEntry, documentEntry]}])
  const {result} = renderHook(() => useFollowingFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))

  const data = result.current.data!
  expect(
    data.pages
      .flat()
      .some(row => row.kind === 'card' && row.content.type === 'livestream'),
  ).toBe(false)
  expect(data.pages.flat()).toHaveLength(1)
  expect(data.livestreams).toEqual([
    expect.objectContaining({
      type: 'livestream',
      view: expect.objectContaining({
        uri: 'https://stream.place/pdx.atproto.camp',
      }),
    }),
  ])
})

it('drops moderation-hidden rows', async () => {
  respondWith([{feed: [hiddenEntry, documentEntry]}])
  const {result} = renderHook(() => useFollowingFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))

  const rows = result.current.data!.pages.flat()
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({
    kind: 'card',
    content: {view: {uri: 'https://debbie.leaflet.pub/post'}},
  })
})

it('returns no rows and no livestreams for an empty timeline', async () => {
  respondWith([{feed: []}])
  const {result} = renderHook(() => useFollowingFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))

  expect(result.current.data!.pages.flat()).toEqual([])
  expect(result.current.data!.livestreams).toEqual([])
  expect(result.current.hasNextPage).toBe(false)
})

it('finds profiles in cached timeline pages', async () => {
  respondWith([{feed: [documentEntry]}])
  const {result} = renderHook(() => useFollowingFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))

  const found = [...findAllProfilesInQueryData(queryClient, debbie.did)]
  expect(found.length).toBeGreaterThan(0)
  expect(found.every(profile => profile.did === debbie.did)).toBe(true)
})
