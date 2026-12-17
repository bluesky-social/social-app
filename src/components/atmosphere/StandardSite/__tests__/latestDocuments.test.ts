import {QueryClient} from '@tanstack/react-query'

import {
  fetchLatestDocuments,
  prefetchLatestPublicationDocuments,
} from '#/components/atmosphere/StandardSite/latestDocuments'

jest.mock('#/lib/api/resolveDidDoc', () => ({
  resolveDidDoc: jest.fn(() =>
    Promise.resolve({
      id: 'did:plc:alice',
      service: [
        {
          id: '#atproto_pds',
          type: 'AtprotoPersonalDataServer',
          serviceEndpoint: 'https://pds.example.com/',
        },
      ],
    }),
  ),
}))

const PUBLICATION = 'at://did:plc:alice/site.standard.publication/blog'
const SITE = 'https://alice.example.com/'

function record(
  rkey: string,
  value: Record<string, unknown>,
): {uri: string; value: Record<string, unknown>} {
  return {
    uri: `at://did:plc:alice/site.standard.document/${rkey}`,
    value: {site: PUBLICATION, ...value},
  }
}

function mockPages(...pages: {records: unknown[]; cursor?: string}[]) {
  const fetchMock = jest.fn<Promise<unknown>, [string, RequestInit?]>()
  for (const page of pages) {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve(page),
    })
  }
  global.fetch = fetchMock as unknown as typeof fetch
  return fetchMock
}

function newQueryClient() {
  return new QueryClient({defaultOptions: {queries: {retry: false}}})
}

describe('fetchLatestDocuments', () => {
  it('keeps this publication’s articles, newest first, three at most', async () => {
    const fetchMock = mockPages({
      records: [
        record('a', {title: 'Oldest', publishedAt: '2026-01-01T00:00:00Z'}),
        record('b', {
          title: 'Other blog',
          publishedAt: '2026-12-01T00:00:00Z',
          site: 'at://did:plc:alice/site.standard.publication/other',
        }),
        record('c', {
          title: ' Newest ',
          publishedAt: '2026-12-09T00:00:00Z',
          path: '/newest',
        }),
        record('d', {title: 'Middle', publishedAt: '2026-06-01T00:00:00Z'}),
        record('e', {title: 'Older', publishedAt: '2026-03-01T00:00:00Z'}),
      ],
    })
    const docs = await fetchLatestDocuments({
      queryClient: newQueryClient(),
      publicationUri: PUBLICATION,
      siteUrl: SITE,
    })
    expect(docs.map(d => d.title)).toEqual(['Newest', 'Middle', 'Older'])
    expect(docs[0].url).toBe('https://alice.example.com/newest')
    expect(docs[1].url).toBe(undefined)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://pds.example.com/xrpc/com.atproto.repo.listRecords?repo=did%3Aplc%3Aalice&collection=site.standard.document&limit=6',
    )
  })

  it('matches articles that point at the site URL', async () => {
    mockPages({
      records: [
        record('a', {
          title: 'By URL',
          publishedAt: '2026-12-01T00:00:00Z',
          site: 'https://alice.example.com',
        }),
      ],
    })
    const docs = await fetchLatestDocuments({
      queryClient: newQueryClient(),
      publicationUri: PUBLICATION,
      siteUrl: SITE,
    })
    expect(docs.map(d => d.title)).toEqual(['By URL'])
  })

  it('reads one more page when the first has too few, then stops', async () => {
    const fetchMock = mockPages(
      {
        records: [record('a', {title: 'One', publishedAt: '2026-12-01Z'})],
        cursor: 'next',
      },
      {records: [], cursor: 'again'},
    )
    await fetchLatestDocuments({
      queryClient: newQueryClient(),
      publicationUri: PUBLICATION,
      siteUrl: SITE,
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][0]).toContain('limit=12')
    expect(fetchMock.mock.calls[1][0]).toContain('cursor=next')
  })

  it('skips records without a title or a valid date', async () => {
    mockPages({
      records: [
        record('a', {title: '  ', publishedAt: '2026-12-01T00:00:00Z'}),
        record('b', {title: 'No date'}),
        record('c', {title: 'Bad date', publishedAt: 'soon'}),
        {uri: 'at://did:plc:alice/site.standard.document/d', value: null},
      ],
    })
    const docs = await fetchLatestDocuments({
      queryClient: newQueryClient(),
      publicationUri: PUBLICATION,
      siteUrl: SITE,
    })
    expect(docs).toEqual([])
  })

  it('throws when the PDS fails, so the query can retry', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ok: false, status: 502}),
    ) as never
    await expect(
      fetchLatestDocuments({
        queryClient: newQueryClient(),
        publicationUri: PUBLICATION,
        siteUrl: SITE,
      }),
    ).rejects.toThrow('listRecords failed: 502')
  })
})

describe('prefetchLatestPublicationDocuments', () => {
  it('loads each publication once and never throws', async () => {
    const fetchMock = jest.fn(() => Promise.resolve({ok: false, status: 500}))
    global.fetch = fetchMock as never
    const view = {
      uri: SITE,
      associatedRefs: [{uri: PUBLICATION, cid: 'bafy'}],
    } as never
    const noRef = {uri: SITE, associatedRefs: []} as never
    await expect(
      prefetchLatestPublicationDocuments(newQueryClient(), [view, view, noRef]),
    ).resolves.toBe(undefined)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
