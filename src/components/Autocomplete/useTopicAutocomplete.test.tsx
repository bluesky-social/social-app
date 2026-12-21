import {type PropsWithChildren} from 'react'
import {Client} from '@atproto/lex'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {renderHook, waitFor} from '@testing-library/react-native'

import {useAppviewClient} from '#/state/session'
import {useTopicAutocomplete} from './useTopicAutocomplete'

jest.mock('#/analytics', () => ({
  Features: {TopicsEnable: 'topics:enable'},
  useAnalytics: () => ({features: {enabled: () => true}}),
}))
jest.mock('#/state/session', () => ({useAppviewClient: jest.fn()}))
jest.mock('./useAutocomplete', () => ({useAutocomplete: jest.fn()}))

it('keeps suggestions through debounce and loading, then shows the new results', async () => {
  const artsResponse = Promise.withResolvers<Response>()
  const prefixes: (string | null)[] = []
  const art = {value: 'Art', postCount: 10, postCountWindow: 2}
  const arts = {value: 'Arts', postCount: 5, postCountWindow: 1}
  jest.mocked(useAppviewClient).mockReturnValue(
    new Client(async path => {
      const prefix = new URL(path, 'https://example.com').searchParams.get('q')
      prefixes.push(prefix)
      if (prefix === 'arts') return artsResponse.promise
      return Response.json({topics: prefix === 'art' ? [art] : []})
    }),
  )
  const queryClient = new QueryClient({
    defaultOptions: {queries: {retry: false, gcTime: Infinity}},
  })
  const {result, rerender} = renderHook(useTopicAutocomplete, {
    initialProps: 'art',
    wrapper: ({children}: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  })
  const values = () => result.current.map(item => item.value)

  await waitFor(() => expect(values()).toEqual(['Art']))

  rerender('arts')
  expect(values()).toEqual(['Art'])
  expect(prefixes).not.toContain('arts')

  await waitFor(() => expect(prefixes).toContain('arts'))
  expect(values()).toEqual(['Art'])

  artsResponse.resolve(Response.json({topics: [arts]}))
  await waitFor(() => expect(values()).toEqual(['Arts']))

  rerender('artszzz')
  expect(values()).toEqual(['Arts'])
  await waitFor(() => expect(values()).toEqual([]))

  rerender('arts')
  await waitFor(() => expect(values()).toEqual(['Arts']))
  rerender('')
  expect(values()).toEqual([])
})

it('shows topic suggestions without treating recent posts as trending', async () => {
  const prefixes: (string | null)[] = []
  const art = {value: 'Art', postCount: 10, postCountWindow: 2}
  const history = {value: 'Art history', postCount: 15, postCountWindow: 0}
  const news = {value: 'Art news', postCount: 5, postCountWindow: 1}
  jest.mocked(useAppviewClient).mockReturnValue(
    new Client(path => {
      const prefix = new URL(path, 'https://example.com').searchParams.get('q')
      prefixes.push(prefix)
      return Promise.resolve(
        Response.json({topics: prefix ? [art, history, news] : [art, history]}),
      )
    }),
  )
  const queryClient = new QueryClient({
    defaultOptions: {queries: {retry: false, gcTime: Infinity}},
  })
  const {result} = renderHook(useTopicAutocomplete, {
    initialProps: 'art',
    wrapper: ({children}: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  })

  await waitFor(() =>
    expect(
      result.current.map(({value, trending}) => [value, trending]),
    ).toEqual([
      ['Art', false],
      ['Art history', false],
      ['Art news', false],
    ]),
  )
  expect(prefixes).toEqual(['art'])
})
