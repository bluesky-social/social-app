import {fetchNextNonEmptyPage} from '../post-quotes'

jest.mock('#/state/session', () => ({}))

function pages(...lengths: number[]) {
  const fetchNextPage = jest.fn()
  for (const [i, length] of lengths.entries()) {
    fetchNextPage.mockResolvedValueOnce({
      data: Array.from({length}),
      hasNextPage: i < lengths.length - 1,
      isError: false,
    })
  }
  return fetchNextPage
}

describe('fetchNextNonEmptyPage', () => {
  it('keeps fetching while the selected list does not grow', async () => {
    // two pages of nothing but duplicates, then one new quote
    const fetchNextPage = pages(3, 3, 4)
    await fetchNextNonEmptyPage(fetchNextPage, 3)
    expect(fetchNextPage).toHaveBeenCalledTimes(3)
  })

  it('stops when there are no more pages', async () => {
    const fetchNextPage = pages(3)
    await fetchNextNonEmptyPage(fetchNextPage, 3)
    expect(fetchNextPage).toHaveBeenCalledTimes(1)
  })
})
