import {makeTopicLink} from '#/lib/routes/links'
import {router} from '#/routes'

it('round-trips declared topics with spaces, reserved characters, and Unicode', () => {
  const topic = 'C++ / 100% #日本語'
  expect(router.matchPath(makeTopicLink(topic))).toEqual(['TopicFeed', {topic}])
  const shareUrl = new URL(makeTopicLink(topic), 'https://bsky.app').toString()
  expect(router.matchPath(shareUrl)).toEqual(['TopicFeed', {topic}])
  expect(router.matchPath('/topic/Config2026')).toEqual([
    'Topic',
    {topic: 'Config2026'},
  ])
})
