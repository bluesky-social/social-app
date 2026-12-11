import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {renderHook, waitFor} from '@testing-library/react-native'

import {useImageEdgeColor} from '../index'

const mockSampleEdge = jest.fn((_uri: string) => Promise.resolve('#123456'))
jest.mock('../sample', () => ({
  sampleImageEdgeColor: (uri: string) => mockSampleEdge(uri),
  sampleImageMainColor: () => Promise.resolve(null),
}))
jest.mock('#/state/queries', () => ({STALE: {INFINITY: Infinity}}))

function wrapperFor(queryClient: QueryClient) {
  return ({children}: {children: React.ReactNode}) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

beforeEach(() => mockSampleEdge.mockClear())

it('waits to read an image until enabled', async () => {
  const queryClient = new QueryClient()
  const {result, rerender} = renderHook(
    ({enabled}: {enabled: boolean}) =>
      useImageEdgeColor('https://img.test/a.jpg', {enabled}),
    {wrapper: wrapperFor(queryClient), initialProps: {enabled: false}},
  )
  expect(mockSampleEdge).not.toHaveBeenCalled()
  expect(result.current).toBe(undefined)

  rerender({enabled: true})
  await waitFor(() => expect(result.current).toBe('#123456'))
  expect(mockSampleEdge).toHaveBeenCalledTimes(1)
})

it('shows a color already read while still waiting', async () => {
  const queryClient = new QueryClient()
  const first = renderHook(() => useImageEdgeColor('https://img.test/a.jpg'), {
    wrapper: wrapperFor(queryClient),
  })
  await waitFor(() => expect(first.result.current).toBe('#123456'))

  const again = renderHook(
    () => useImageEdgeColor('https://img.test/a.jpg', {enabled: false}),
    {wrapper: wrapperFor(queryClient)},
  )
  expect(again.result.current).toBe('#123456')
  expect(mockSampleEdge).toHaveBeenCalledTimes(1)
})
