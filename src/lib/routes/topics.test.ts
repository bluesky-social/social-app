import {makeTopicLink} from '#/lib/routes/links'
import {router} from '#/routes'

it('round-trips declared topics with spaces, reserved characters, and Unicode', () => {
  const value = 'C++ / 100% #日本語'
  const path = makeTopicLink(value)
  expect(path).toBe(
    '/topic?value=C%2B%2B%20%2F%20100%25%20%23%E6%97%A5%E6%9C%AC%E8%AA%9E',
  )
  expect(router.matchPath(path)).toEqual(['TopicFeed', {value}])

  const shareUrl = new URL(path, 'https://bsky.app').toString()
  expect(router.matchPath(shareUrl)).toEqual(['TopicFeed', {value}])

  const navigationPath = router.matchName('TopicFeed')!.build({value})
  expect(router.matchPath(navigationPath)).toEqual(['TopicFeed', {value}])
})

it.each(['/topic/Config2026', '/topics?topic=Config2026'])(
  'routes retired topic URL %s to the topic feed',
  path => {
    expect(router.matchPath(path)).toEqual(['TopicFeed', {value: 'Config2026'}])
  },
)

it('decodes legacy topic links without double-decoding query values', () => {
  const value = 'C++ / 100% #日本語'
  const encoded = encodeURIComponent(value)
  expect(router.matchPath(`/topic/${encoded}`)).toEqual(['TopicFeed', {value}])
  expect(router.matchPath(`/topics?topic=${encoded}`)).toEqual([
    'TopicFeed',
    {value},
  ])
  expect(router.matchPath('/topic/%E0%A4')).toEqual(['NotFound', {}])
})
