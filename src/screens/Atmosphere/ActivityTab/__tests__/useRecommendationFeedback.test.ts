import {act, renderHook} from '@testing-library/react-native'

import {article} from '#/screens/Atmosphere/ActivityTab/__tests__/fixtures'
import {type RecommendedItem} from '#/screens/Atmosphere/ActivityTab/data/mix'
import {useRecommendationFeedback} from '#/screens/Atmosphere/ActivityTab/data/useRecommendationFeedback'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {useFeedFeedbackCore} from '#/features/feedFeedback'

const mockSendInteraction = jest.fn()
jest.mock('#/features/feedFeedback', () => ({
  useFeedFeedbackCore: jest.fn(({enabled}: {enabled: boolean}) => ({
    enabled,
    sendInteraction: mockSendInteraction,
  })),
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({hasSession: true}),
}))
jest.mock('#/components/atmosphere/metrics/context', () => ({
  useAtmosphereIsActive: () => true,
}))

const DOCUMENT = 'at://did:web:author.test/site.standard.document/1'
const destination = {
  feedUri: 'at://did:web:recommendations.test/app.bsky.feed.generator/mixed',
  feedDid: 'did:web:activity-feedback.test',
}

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
      useRecommendationFeedback({
        items: [item],
        recIdStr: item.reqId,
        ...destination,
      }),
    )

    expect(useFeedFeedbackCore).toHaveBeenLastCalledWith({
      ...destination,
      enabled: true,
      viewContext: 'feed',
    })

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

it('disables feedback for a legacy response without a destination instead of falling back', () => {
  renderHook(() =>
    useRecommendationFeedback({
      items: [],
      recIdStr: 'legacy-request',
    } as unknown as Parameters<typeof useRecommendationFeedback>[0]),
  )
  expect(useFeedFeedbackCore).toHaveBeenLastCalledWith({
    feedUri: undefined,
    feedDid: undefined,
    enabled: false,
    viewContext: 'feed',
  })
})
