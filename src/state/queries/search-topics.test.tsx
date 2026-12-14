import {type PropsWithChildren} from 'react'
import {Client} from '@atproto/lex'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {renderHook, waitFor} from '@testing-library/react-native'

import {useAppviewClient} from '#/state/session'
import {
  getRecentTopics,
  rememberPublishedTopics,
  useRecentTopic,
} from '#/view/com/composer/topics/recentTopics'
import {account} from '#/storage'
import {useSearchTopicsQuery} from './search-topics'

jest.mock('#/state/session', () => ({
  useAppviewClient: jest.fn(),
}))

jest.mock('#/storage', () => ({account: {get: jest.fn(), set: jest.fn()}}))

it('fetches active and prefix suggestions only when enabled and keeps their results separate', async () => {
  const trending = {value: 'NBA Cup', postCount: 10400, postCountWindow: 700}
  const match = {value: 'Config2026', postCount: 504, postCountWindow: 100}
  const fetchHandler = jest.fn((path: string) => {
    const url = new URL(path, 'https://example.com')
    const topics = url.searchParams.has('q') ? [match] : [trending]
    return Promise.resolve(
      new Response(JSON.stringify({topics}), {
        headers: {'Content-Type': 'application/json'},
      }),
    )
  })
  jest.mocked(useAppviewClient).mockReturnValue(new Client(fetchHandler))
  const client = new QueryClient({
    defaultOptions: {queries: {retry: false, gcTime: Infinity}},
  })
  const wrapper = ({children}: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const {result, rerender} = renderHook(
    ({q, enabled}: {q: string; enabled: boolean}) =>
      useSearchTopicsQuery(q, enabled),
    {wrapper, initialProps: {q: '', enabled: false}},
  )

  expect(fetchHandler).not.toHaveBeenCalled()

  rerender({q: '', enabled: true})
  await waitFor(() => expect(result.current.data).toEqual([trending]))
  const active = new URL(fetchHandler.mock.calls[0][0], 'https://example.com')
  expect(active.pathname).toBe('/xrpc/app.bsky.feed.searchTopics')
  expect(active.searchParams.has('q')).toBe(false)

  rerender({q: 'confi', enabled: true})
  expect(result.current.data).toBeUndefined()
  await waitFor(() => expect(result.current.data).toEqual([match]))
  const prefix = new URL(fetchHandler.mock.calls[1][0], 'https://example.com')
  expect(prefix.pathname).toBe(active.pathname)
  expect(prefix.searchParams.get('q')).toBe('confi')
})

it('refreshes a recent topic on reopen and uses only its exact match', async () => {
  const other = {value: 'Designsky News', postCount: 500, postCountWindow: 100}
  const match = {value: 'Designsky', postCount: 42, postCountWindow: 5}
  const updated = {...match, postCount: 47, postCountWindow: 10}
  const response = (topic: typeof match) =>
    new Response(JSON.stringify({topics: [other, topic]}), {
      headers: {'Content-Type': 'application/json'},
    })
  const fetchHandler = jest
    .fn()
    .mockResolvedValueOnce(response(match))
    .mockResolvedValueOnce(response(updated))
  jest.mocked(useAppviewClient).mockReturnValue(new Client(fetchHandler))
  const client = new QueryClient({
    defaultOptions: {queries: {retry: false, gcTime: Infinity}},
  })
  const wrapper = ({children}: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )

  const first = renderHook(() => useRecentTopic('designsky'), {wrapper})
  await waitFor(() => expect(first.result.current).toEqual(match))
  first.unmount()

  const reopened = renderHook(() => useRecentTopic('designsky'), {wrapper})
  expect(reopened.result.current).toBeUndefined()
  await waitFor(() => expect(reopened.result.current).toEqual(updated))
  expect(fetchHandler).toHaveBeenCalledTimes(2)
})

it('shows and stores at most three recent topics for an account', () => {
  const did = 'did:plc:alice'
  jest
    .mocked(account.get)
    .mockReturnValue(['One', 'Two', 'Three', 'Four', 'Five'])

  expect(getRecentTopics(did)).toEqual(['One', 'Two', 'Three'])

  rememberPublishedTopics(did, ['Two', 'New'])
  expect(account.set).toHaveBeenCalledWith(
    [did, 'recentPostTopics'],
    ['Two', 'New', 'One'],
  )
})
