import {getLiveNowHost, isAllowedLiveNowHost} from '#/features/liveNow/utils'

describe('isAllowedLiveNowHost', () => {
  const allowed = new Set(['youtube.com', 'twitch.tv', 'nba.smart.link'])
  const check = (url: string) =>
    isAllowedLiveNowHost(getLiveNowHost(url), allowed)

  it.each([
    'https://youtube.com/watch',
    'https://www.youtube.com/watch',
    'https://m.youtube.com/watch',
    'https://clips.twitch.tv/x',
    'https://twitch.tv./x',
    'https://TWITCH.TV/x',
    'https://nba.smart.link/x',
  ])('allows %s', url => {
    expect(check(url)).toBe(true)
  })

  it.each([
    'https://evilyoutube.com',
    'https://youtube.com.evil.com',
    'https://youtube.co.uk',
    'https://smart.link/x',
    'https://other.smart.link/x',
    'https://127.0.0.1',
    'https://localhost',
  ])('rejects %s', url => {
    expect(check(url)).toBe(false)
  })
})
