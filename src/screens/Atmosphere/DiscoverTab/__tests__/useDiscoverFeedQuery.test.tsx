import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {renderHook, waitFor} from '@testing-library/react-native'

import {
  article,
  gallery,
  label,
  moderationOpts as mockModerationOpts,
} from '#/screens/Atmosphere/activity/__tests__/fixtures'
import {app} from '#/lexicons'
import {useDiscoverFeedQuery} from '../useDiscoverFeedQuery'

const mockCall = jest.fn()
jest.mock('#/state/session', () => ({
  useAppviewClient: () => ({call: mockCall}),
  useSession: () => ({currentAccount: {did: 'did:plc:viewer'}}),
}))
jest.mock('#/state/cache/profile-shadow', () => ({
  useApplyProfileShadow: () => (profile: unknown) => profile,
}))
jest.mock('#/state/preferences/languages', () => ({
  useLanguagePrefs: () => ({contentLanguages: ['en']}),
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => mockModerationOpts,
}))
jest.mock('#/state/queries/preferences', () => ({
  usePreferencesQuery: () => ({data: undefined}),
}))
jest.mock('#/env', () => ({IS_WEB: false}))
jest.mock('#/storage', () => ({device: {get: jest.fn()}}))

const endpoint = app.bsky.unspecced.getAtmosphereRecommendedActivity

const response: app.bsky.unspecced.getAtmosphereRecommendedActivity.$OutputBody =
  {
    items: [
      {view: article(), feedContext: 'grain:opaque:context'},
      {view: gallery()},
      // The same hydrated URL again, from a different source record.
      {view: article(), feedContext: 'standard_site:other'},
      {
        view: article('hidden.pckt.blog', {labels: [label('!hide')]}),
      },
    ],
    recIdStr: '18446744073709551615',
    feedUri: 'at://did:web:recommendations.test/app.bsky.feed.generator/mixed',
    feedDid: 'did:web:activity-feedback.test',
  }

function wrapper({children}: {children: React.ReactNode}) {
  const queryClient = new QueryClient({
    defaultOptions: {queries: {retry: false, gcTime: Infinity}},
  })
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

beforeEach(() => {
  mockCall.mockReset()
  mockCall.mockResolvedValue(response)
})

it('requests 50 recommendations in the content languages', async () => {
  const {result} = renderHook(() => useDiscoverFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(mockCall).toHaveBeenCalledTimes(1)
  expect(mockCall).toHaveBeenCalledWith(
    endpoint,
    {limit: 50, langs: ['en']},
    expect.objectContaining({
      headers: expect.objectContaining({'Accept-Language': 'en'}),
    }),
  )
})

it('drops duplicate and moderation-hidden items, and carries the feedback destination', async () => {
  const {result} = renderHook(() => useDiscoverFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  const data = result.current.data!
  expect(data.recommendations).toMatchObject({
    recIdStr: response.recIdStr,
    feedUri: response.feedUri,
    feedDid: response.feedDid,
    items: [
      {
        reqId: response.recIdStr,
        feedContext: 'grain:opaque:context',
        content: {
          type: 'article',
          view: {uri: 'https://debbie.leaflet.pub/post'},
        },
      },
      {content: {type: 'gallery'}},
    ],
  })
  expect(data.recommendations?.items).toHaveLength(2)
  const rowItems = data.rows.flatMap(row =>
    row.kind === 'recommended' ? [row.item] : [],
  )
  expect(rowItems).toEqual(data.recommendations?.items)
})

it('surfaces a failed request as an error', async () => {
  mockCall.mockRejectedValue(new Error('not deployed yet'))
  const {result} = renderHook(() => useDiscoverFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isError).toBe(true))
  expect(result.current.data).toBeUndefined()
})
