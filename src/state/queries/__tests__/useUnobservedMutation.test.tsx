import {type PropsWithChildren} from 'react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {act, renderHook, waitFor} from '@testing-library/react-native'

import {useUnobservedMutation} from '../util'

function setup<TVariables>(
  options: Parameters<
    typeof useUnobservedMutation<string, Error, TVariables>
  >[0],
) {
  const queryClient = new QueryClient()
  let renders = 0
  const {result} = renderHook(
    () => {
      renders++
      return useUnobservedMutation(options)
    },
    {
      wrapper: ({children}: PropsWithChildren) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    },
  )
  return {queryClient, result, getRenders: () => renders}
}

describe('useUnobservedMutation', () => {
  it('runs the mutation and its callbacks without re-rendering', async () => {
    const onSuccess = jest.fn()
    const {result, getRenders} = setup({
      mutationFn: (name: string) => Promise.resolve(`hello ${name}`),
      onSuccess,
    })
    const rendersBefore = getRenders()

    let value: string | undefined
    await act(async () => {
      value = await result.current.mutateAsync('world')
    })

    expect(value).toBe('hello world')
    expect(onSuccess).toHaveBeenCalledWith(
      'hello world',
      'world',
      undefined,
      expect.anything(),
    )
    expect(getRenders()).toBe(rendersBefore)
  })

  it('rejects with the mutation error and calls onError', async () => {
    const error = new Error('nope')
    const onError = jest.fn()
    const {result} = setup({
      mutationFn: () => Promise.reject(error),
      onError,
    })

    await act(async () => {
      await expect(result.current.mutateAsync(undefined)).rejects.toBe(error)
    })
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('lets settled mutations be garbage collected', async () => {
    const {queryClient, result} = setup({
      mutationFn: () => Promise.resolve('done'),
      gcTime: 0,
    })

    await act(async () => {
      await result.current.mutateAsync(undefined)
    })

    await waitFor(() => {
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0)
    })
  })
})
