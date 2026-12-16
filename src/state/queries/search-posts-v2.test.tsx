import {Client} from '@atproto/lex'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {renderHook, waitFor} from '@testing-library/react-native'

import {useAppviewClient} from '#/state/session'
import {useSearchPostsV2Query} from './search-posts-v2'

jest.mock('#/state/session', () => ({useAppviewClient: jest.fn()}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => ({}),
}))

it.each([
  ['top', 'top'],
  ['latest', 'recent'],
] as const)(
  'requests declared topics with the %s sort',
  async (sort, expectedSort) => {
    const topic = 'C++ and design'
    const fetchHandler = jest.fn((path: string) => {
      const {pathname, searchParams} = new URL(path, 'https://example.com')
      expect(pathname).toBe('/xrpc/app.bsky.feed.searchPostsV2')
      expect(searchParams.getAll('topics')).toEqual([topic])
      expect(searchParams.has('query')).toBe(false)
      expect(searchParams.get('sort')).toBe(expectedSort)
      return Promise.resolve(
        new Response(JSON.stringify({posts: []}), {
          headers: {'Content-Type': 'application/json'},
        }),
      )
    })
    jest.mocked(useAppviewClient).mockReturnValue(new Client(fetchHandler))
    const client = new QueryClient({defaultOptions: {queries: {retry: false}}})
    const {result} = renderHook(
      () => useSearchPostsV2Query({query: '', topic, sort}),
      {
        wrapper: ({children}: React.PropsWithChildren) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  },
)
