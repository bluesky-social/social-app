import {hasMovedHost} from './moved-account'

jest.mock('#/state/queries/pds-detection', () => ({}))

const BSKY = 'https://bsky.social/'
const BSKY_PDS = 'https://morel.us-east.host.bsky.network'

describe('hasMovedHost', () => {
  it.each([
    ['left Bluesky', BSKY, 'https://pds.example.com', true],
    ['left Bluesky, signed in to its PDS', BSKY_PDS, 'https://a.com', true],
    ['joined Bluesky', 'https://pds.example.com/', BSKY_PDS, true],
    ['changed provider', 'https://a.com/', 'https://b.com', true],
    ['Bluesky account on its own PDS', BSKY, BSKY_PDS, false],
    [
      'moved between Bluesky PDSes',
      BSKY_PDS,
      'https://amanita.us-east.host.bsky.network',
      false,
    ],
    ['same PDS, trailing slash', 'https://a.com/', 'https://a.com', false],
    ['malformed endpoint', BSKY, 'not a url', false],
  ])('%s', (_name, service, pdsUrl, expected) => {
    expect(hasMovedHost(service, pdsUrl)).toBe(expected)
  })
})
