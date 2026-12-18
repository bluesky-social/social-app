import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {renderHook, waitFor} from '@testing-library/react-native'

import {
  article,
  livestream,
  moderationOpts as mockModerationOpts,
} from '#/screens/Atmosphere/ActivityTab/__tests__/fixtures'
import {useActivityFeedQuery} from '#/screens/Atmosphere/ActivityTab/data/useActivityFeedQuery'
import {app} from '#/lexicons'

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

const response: app.bsky.unspecced.getAtmosphereRecommendedActivity.$OutputBody =
  {
    items: [{view: article(), feedContext: 'activity:opaque:context'}],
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
  mockCall.mockImplementation(endpoint => {
    if (endpoint === app.bsky.unspecced.getAtmosphereTimelineV2) {
      return Promise.resolve({feed: [], relatedViews: []})
    }
    return Promise.resolve(response)
  })
})

it('keeps the mixed request free of kind and carries its response destination to feedback', async () => {
  const endpoint = app.bsky.unspecced.getAtmosphereRecommendedActivity
  expect(endpoint.$output.schema.parse(response)).toEqual(response)
  expect(() =>
    endpoint.$output.schema.parse({...response, feedDid: undefined}),
  ).toThrow()

  const {result} = renderHook(() => useActivityFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(mockCall).toHaveBeenCalledWith(
    endpoint,
    {limit: 50, langs: ['en']},
    expect.anything(),
  )
  expect(result.current.data?.recommendations).toMatchObject({
    recIdStr: response.recIdStr,
    feedUri: response.feedUri,
    feedDid: response.feedDid,
    items: [
      {
        reqId: response.recIdStr,
        feedContext: 'activity:opaque:context',
        content: {type: 'article'},
      },
    ],
  })
})

it('does not invent a feedback destination if recommendations fail', async () => {
  mockCall.mockImplementation(endpoint =>
    endpoint === app.bsky.unspecced.getAtmosphereTimelineV2
      ? Promise.resolve({feed: [], relatedViews: []})
      : Promise.reject(new Error('not deployed yet')),
  )
  const {result} = renderHook(() => useActivityFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(result.current.data?.recommendations).toBeUndefined()
})

it('leaves recommended livestreams to the live now row', async () => {
  mockCall.mockImplementation(endpoint =>
    endpoint === app.bsky.unspecced.getAtmosphereTimelineV2
      ? Promise.resolve({feed: [], relatedViews: []})
      : Promise.resolve({
          ...response,
          items: [{view: livestream()}, ...response.items],
        }),
  )
  const {result} = renderHook(() => useActivityFeedQuery(), {wrapper})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(
    result.current.data?.recommendations?.items.map(item => item.content.type),
  ).toEqual(['article'])
})
