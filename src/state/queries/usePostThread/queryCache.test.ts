import {QueryClient} from '@tanstack/react-query'

import {getEntityStore} from '#/state/entities'
import {ingest} from '#/state/entities/snapshots'
import {findPostNumberingInQueryData as findPostNumberingInExploreFeedPreviewsQueryData} from '#/state/queries/explore-feed-previews'
import {findPostNumberingInQueryData as findPostNumberingInFeedQueryData} from '#/state/queries/post-feed'
import {type app} from '#/lexicons'
import {getThreadPlaceholder} from './queryCache'

jest.mock('#/state/queries/explore-feed-previews', () => ({
  findPostNumberingInQueryData: jest.fn(),
}))
jest.mock('#/state/queries/post-feed', () => ({
  findPostNumberingInQueryData: jest.fn(),
}))
jest.mock('#/state/queries/usePostThread', () => ({
  usePostThreadContext: jest.fn(),
}))

const URI = 'at://did:plc:alice/app.bsky.feed.post/1'

function post(likeCount: number) {
  return {
    $type: 'app.bsky.feed.defs#postView',
    uri: URI,
    cid: 'bafy',
    author: {did: 'did:plc:alice', handle: 'alice.test'},
    record: {},
    indexedAt: '2026-12-12T00:00:00.000Z',
    likeCount,
  } as app.bsky.feed.defs.PostView
}

describe('getThreadPlaceholder', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    jest.resetAllMocks()
    queryClient = new QueryClient()
    jest.mocked(findPostNumberingInFeedQueryData).mockReturnValue(undefined)
    jest
      .mocked(findPostNumberingInExploreFeedPreviewsQueryData)
      .mockReturnValue(undefined)
  })

  it('combines feed numbering with the snapshot of the post', () => {
    const cached = post(4)
    ingest(getEntityStore(queryClient).snapshots, cached)
    jest.mocked(findPostNumberingInFeedQueryData).mockReturnValue({
      opThreadPostIndex: 2,
      opThreadPostCount: 4,
    })

    expect(getThreadPlaceholder(queryClient, URI)?.value).toMatchObject({
      post: cached,
      opThread: true,
      opThreadPostIndex: 2,
      opThreadPostCount: 4,
    })
  })

  it('keeps non-numbered placeholders out of the OP thread', () => {
    ingest(getEntityStore(queryClient).snapshots, post(1))

    const placeholder = getThreadPlaceholder(queryClient, URI)

    expect(placeholder?.value).toMatchObject({opThread: false})
    expect(placeholder?.value).not.toHaveProperty('opThreadPostIndex')
    expect(placeholder?.value).not.toHaveProperty('opThreadPostCount')
  })

  it('finds a post by a handle URI once the author has been seen', () => {
    const {snapshots} = getEntityStore(queryClient)
    ingest(snapshots, post(1))
    ingest(snapshots, post(1).author)

    expect(
      getThreadPlaceholder(queryClient, 'at://alice.test/app.bsky.feed.post/1'),
    ).toBeDefined()
  })

  it('returns nothing for a post it has never seen', () => {
    expect(getThreadPlaceholder(queryClient, URI)).toBeUndefined()
  })
})
