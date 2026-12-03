import {act, renderHook} from '@testing-library/react-native'

import {article} from '#/screens/Atmosphere/activity/__tests__/fixtures'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {type RecommendedItem} from '../mix'
import {useRecommendationFeedback} from '../useRecommendationFeedback'

const mockSendInteraction = jest.fn()
jest.mock('#/features/feedFeedback', () => ({
  useFeedFeedbackCore: () => ({
    enabled: true,
    sendInteraction: mockSendInteraction,
  }),
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({hasSession: true}),
}))
jest.mock('#/screens/Atmosphere/metrics/context', () => ({
  useAtmosphereIsActive: () => true,
}))

const DOCUMENT = 'at://did:web:author.test/site.standard.document/1'

function ref(uri: string) {
  return {uri, cid: 'invalid-cid'} as NonNullable<
    AtmosphereContent['view']['associatedRefs']
  >[number]
}

it.each([
  undefined,
  'standard_site_topics:de:photography',
  'future:opaque:value',
])(
  "echoes each item's unmodified feedContext with feedback: %s",
  feedContext => {
    mockSendInteraction.mockClear()
    const item: RecommendedItem = {
      reqId: 'recommendation-request',
      feedContext,
      content: {
        type: 'article',
        view: article(undefined, {associatedRefs: [ref(DOCUMENT)]}),
      },
      moderation: {blur: false} as RecommendedItem['moderation'],
    }
    const {result} = renderHook(() =>
      useRecommendationFeedback({items: [item], recIdStr: item.reqId}),
    )

    act(() => {
      result.current.onItemSeen(item, 0)
      const send = result.current.forItem(item)
      send?.('app.bsky.feed.defs#clickthroughItem')
      send?.('app.bsky.feed.defs#interactionLike')
      send?.('app.bsky.feed.defs#interactionUnspecced', {type: 'save'})
    })

    expect(
      mockSendInteraction.mock.calls.map(([interaction]) => interaction),
    ).toEqual(
      [
        'app.bsky.feed.defs#interactionSeen',
        'app.bsky.feed.defs#clickthroughItem',
        'app.bsky.feed.defs#interactionLike',
        'app.bsky.feed.defs#interactionUnspecced',
      ].map(event => ({
        item: DOCUMENT,
        event,
        reqId: item.reqId,
        feedContext,
        ...(event === 'app.bsky.feed.defs#interactionUnspecced'
          ? {payload: {type: 'save'}}
          : {}),
      })),
    )
  },
)
