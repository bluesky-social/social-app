import {Platform} from 'react-native'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {renderHook, waitFor} from '@testing-library/react-native'

import {useApplyProfileShadow} from '#/state/cache/profile-shadow'
import {castAsShadow} from '#/state/cache/types'
import {useLanguagePrefs} from '#/state/preferences/languages'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {usePreferencesQuery} from '#/state/queries/preferences'
import {useAppviewClient} from '#/state/session'
import {
  article,
  label,
  moderationOpts,
  paul,
  publication,
} from '#/screens/Atmosphere/ActivityTab/__tests__/fixtures'
import {
  findAllProfilesInQueryData,
  useRecommendedPublicationsQuery,
} from '#/screens/Atmosphere/ActivityTab/data/useRecommendedPublicationsQuery'
import {app} from '#/lexicons'

jest.mock('#/state/cache/profile-shadow', () => ({
  useApplyProfileShadow: jest.fn(),
}))
jest.mock('#/state/preferences/languages', () => ({
  useLanguagePrefs: jest.fn(),
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: jest.fn(),
}))
jest.mock('#/state/queries/preferences', () => ({
  usePreferencesQuery: jest.fn(),
}))
jest.mock('#/state/session', () => ({useAppviewClient: jest.fn()}))
jest.mock('#/env', () => ({IS_WEB: false}))
jest.mock('#/storage', () => ({device: {get: jest.fn()}}))

jest.unmock('multiformats/cid')

const recIdStr = '18446744073709551615'
const first = {
  ...publication(),
  description: '',
  associatedProfiles: [paul],
  associatedRefs: [
    {
      uri: `at://${paul.did}/site.standard.publication/1` as const,
      cid: 'bafyreiaxduxpwdpjgvve3klfs4flkwjwfqiurszw4o6jvjarpqqmeqwiza',
    },
  ],
}
const second = {
  ...publication(),
  uri: 'https://second.test' as const,
  description: 'A much longer description that must not affect Iris ordering.',
}
const response: app.bsky.unspecced.getAtmosphereRecommendations.$OutputBody = {
  items: [
    {view: first, feedContext: 'iris:opaque:first'},
    {view: second, feedContext: 'iris:opaque:second'},
  ],
  recIdStr,
  feedUri:
    'at://did:web:recommendations.test/app.bsky.feed.generator/publications',
  feedDid: 'did:web:publication-feedback.test',
}

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: {queries: {gcTime: Infinity, retry: false}},
  })
  const client = {
    did: 'did:plc:viewer',
    call: jest.fn().mockResolvedValue(response),
  }
  jest.mocked(useAppviewClient).mockReturnValue(client as never)
  const wrapper = ({children}: {children: React.ReactNode}) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return {client, queryClient, wrapper}
}

beforeEach(() => {
  jest.clearAllMocks()
  jest
    .mocked(useApplyProfileShadow)
    .mockReturnValue(profile => castAsShadow(profile))
  jest.mocked(useModerationOpts).mockReturnValue(moderationOpts)
  jest
    .mocked(useLanguagePrefs)
    .mockReturnValue({contentLanguages: ['en', 'fr']} as ReturnType<
      typeof useLanguagePrefs
    >)
  jest
    .mocked(usePreferencesQuery)
    .mockReturnValue({data: undefined} as ReturnType<
      typeof usePreferencesQuery
    >)
})

it('requests only publications and retains Iris order and feedback context', async () => {
  const {client, wrapper} = setup()
  const endpoint = app.bsky.unspecced.getAtmosphereRecommendations
  expect(endpoint.$params.parse({kind: 'publications', limit: 5}).kind).toBe(
    'publications',
  )
  expect(() => endpoint.$params.parse({})).toThrow()
  expect(endpoint.$output.schema.parse(response)).toEqual(response)

  const {result} = renderHook(() => useRecommendedPublicationsQuery(), {
    wrapper,
  })
  await waitFor(() => expect(result.current.isSuccess).toBe(true))

  expect(client.call).toHaveBeenCalledWith(
    endpoint,
    {kind: 'publications', limit: 5, langs: ['en', 'fr']},
    {
      signal: expect.any(AbortSignal),
      headers: {
        'Accept-Language': 'en,fr',
        'x-atproto-bsky-platform': Platform.OS,
        'x-atproto-bsky-topics': '',
      },
    },
  )
  expect(result.current.data).toMatchObject({
    feedUri: response.feedUri,
    feedDid: response.feedDid,
  })
  expect(
    result.current.data?.items.map(item => ({
      uri: item.content.view.uri,
      reqId: item.reqId,
      feedContext: item.feedContext,
    })),
  ).toEqual([
    {uri: first.uri, reqId: recIdStr, feedContext: 'iris:opaque:first'},
    {uri: second.uri, reqId: recIdStr, feedContext: 'iris:opaque:second'},
  ])
})

it('drops duplicates, non-publications, and publications that would need a blur', async () => {
  const {client, wrapper} = setup()
  client.call.mockResolvedValue({
    ...response,
    items: [
      response.items[0],
      response.items[0],
      {view: article()},
      {
        view: {
          ...publication(),
          uri: 'https://hidden.test',
          labels: [label('porn')],
        },
      },
      response.items[1],
    ],
  })
  const {result} = renderHook(() => useRecommendedPublicationsQuery(), {
    wrapper,
  })
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(result.current.data?.items.map(item => item.content.view.uri)).toEqual(
    [first.uri, second.uri],
  )
})

it('waits for moderation options before loading', async () => {
  const {client, wrapper} = setup()
  jest.mocked(useModerationOpts).mockReturnValue(undefined)
  const {result, rerender} = renderHook(
    () => useRecommendedPublicationsQuery(),
    {wrapper},
  )
  expect(result.current.isPending).toBe(true)
  expect(client.call).not.toHaveBeenCalled()

  jest.mocked(useModerationOpts).mockReturnValue(moderationOpts)
  rerender({})
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
})

it('applies profile shadows without mutating the response and exposes cached profiles', async () => {
  const {queryClient, wrapper} = setup()
  const {result, rerender} = renderHook(
    () => useRecommendedPublicationsQuery(),
    {wrapper},
  )
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect([...findAllProfilesInQueryData(queryClient, paul.did)]).toEqual([paul])

  jest.mocked(useApplyProfileShadow).mockReturnValue(profile =>
    castAsShadow({
      ...profile,
      viewer: {...profile.viewer, muted: true},
    }),
  )
  rerender({})
  await waitFor(() => expect(result.current.data?.items).toHaveLength(1))
  expect(result.current.data?.items[0].content.view.uri).toBe(second.uri)
  expect(first.associatedProfiles[0]).toBe(paul)
  expect(paul.viewer?.muted).not.toBe(true)
})
