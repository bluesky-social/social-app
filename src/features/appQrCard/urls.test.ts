import {
  getAppQrContext,
  getAppQrInstallType,
  getAppQrOpenType,
  getAppQrUrl,
} from './urls'

describe('getAppQrContext', () => {
  it('maps a post thread route', () => {
    expect(
      getAppQrContext('PostThread', {name: 'alice.com', rkey: '3abc'}),
    ).toEqual({type: 'post', name: 'alice.com', rkey: '3abc'})
  })

  it('maps a profile route', () => {
    expect(getAppQrContext('Profile', {name: 'alice.com'})).toEqual({
      type: 'profile',
      name: 'alice.com',
    })
  })

  it('returns null for other routes or missing params', () => {
    expect(getAppQrContext('Home', {})).toBeNull()
    expect(getAppQrContext('Profile', undefined)).toBeNull()
    expect(getAppQrContext('PostThread', {name: 'alice.com'})).toBeNull()
  })
})

describe('getAppQrUrl', () => {
  it('builds a post URL with the ref param', () => {
    expect(getAppQrUrl({type: 'post', name: 'alice.com', rkey: '3abc'})).toBe(
      'https://bsky.app/profile/alice.com/post/3abc?ref=web_qr',
    )
  })

  it('builds a profile URL for a DID', () => {
    expect(getAppQrUrl({type: 'profile', name: 'did:plc:abc'})).toBe(
      'https://bsky.app/profile/did:plc:abc?ref=web_qr',
    )
  })
})

describe('getAppQrOpenType', () => {
  it('detects opens from the QR card', () => {
    expect(
      getAppQrOpenType(
        'https://bsky.app/profile/alice.com/post/3abc?ref=web_qr',
      ),
    ).toBe('post')
    expect(
      getAppQrOpenType('https://bsky.app/profile/alice.com?ref=web_qr'),
    ).toBe('profile')
  })

  it('ignores other URLs', () => {
    expect(getAppQrOpenType('https://bsky.app/profile/alice.com')).toBeNull()
    expect(getAppQrOpenType('not a url')).toBeNull()
  })
})

describe('getAppQrInstallType', () => {
  it('detects installs from the QR card', () => {
    expect(
      getAppQrInstallType(
        'utm_campaign=web_qr&utm_content=%2Fprofile%2Falice.com%2Fpost%2F3abc&utm_medium=qr&utm_source=web_qr',
      ),
    ).toBe('post')
    expect(
      getAppQrInstallType(
        'utm_source=web_qr&utm_content=%2Fprofile%2Fdid%3Aplc%3Aabc',
      ),
    ).toBe('profile')
  })

  it('ignores other referrers', () => {
    expect(
      getAppQrInstallType('utm_source=google-play&utm_medium=organic'),
    ).toBeNull()
    expect(
      getAppQrInstallType(
        'utm_source=bluesky&utm_content=starterpack_alice.com_3abc',
      ),
    ).toBeNull()
    expect(getAppQrInstallType('')).toBeNull()
  })
})
