import {getFetchedAt} from '#/state/entities/fetchedAt'

describe('createQueryClient', () => {
  /*
   * react-query.tsx starts an AppState-polling interval on import, which
   * would outlive this file and crash the next suite in the worker.
   */
  beforeAll(() => jest.useFakeTimers())
  afterAll(() => {
    jest.clearAllTimers()
    jest.useRealTimers()
  })

  /*
   * The entity store tells how old data is by stamping the objects each fetch
   * creates (see trackFetchedAt). Structural sharing would hand back objects
   * from an earlier fetch, which keep their old stamp.
   */
  it('turns off structural sharing for the entity store', async () => {
    const {createQueryClient} = await import('../react-query')
    const queryClient = createQueryClient()
    expect(queryClient.getDefaultOptions().queries?.structuralSharing).toBe(
      false,
    )

    const first = await queryClient.fetchQuery({
      queryKey: ['q'],
      queryFn: () => ({post: {uri: 'at://post'}}),
    })
    const second = await queryClient.fetchQuery({
      queryKey: ['q'],
      queryFn: () => ({post: {uri: 'at://post'}}),
      staleTime: 0,
    })
    expect(second.post).not.toBe(first.post)
    expect(getFetchedAt(second.post)).toBeDefined()
  })
})
