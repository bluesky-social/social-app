import {getReadableImageUri} from '../sample.web'

jest.mock('#/lib/constants', () => ({
  LINK_IMAGE_PROXY: () => 'https://proxy.test/v1/image?url=',
}))

const CID = 'did:plc:alice/bafkreiabc'

describe('getReadableImageUri', () => {
  it('reads a CDN banner as a feed thumbnail, through the proxy', () => {
    expect(
      getReadableImageUri(`https://cdn.bsky.app/img/banner/plain/${CID}`),
    ).toBe(
      'https://proxy.test/v1/image?url=' +
        encodeURIComponent(
          `https://cdn.bsky.app/img/feed_thumbnail/plain/${CID}`,
        ),
    )
  })

  it('keeps a CDN image that is already small, through the proxy', () => {
    const avatar = `https://cdn.bsky.app/img/avatar_thumbnail/plain/${CID}@jpeg`
    expect(getReadableImageUri(avatar)).toBe(
      'https://proxy.test/v1/image?url=' + encodeURIComponent(avatar),
    )
  })

  it('reads other hosts directly', () => {
    const other = 'https://images.example.com/cover.jpg'
    expect(getReadableImageUri(other)).toBe(other)
  })
})
