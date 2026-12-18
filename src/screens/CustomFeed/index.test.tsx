import {type StyleProp, type ViewStyle} from 'react-native'
import {render} from '@testing-library/react-native'

import {type FeedSourceFeedInfo} from '#/state/queries/feed'
import {type UsePreferencesQueryResponse} from '#/state/queries/preferences'
import {CustomFeedScreenInner} from '#/screens/CustomFeed'

let capturedPostFeedStyle: StyleProp<ViewStyle>

jest.mock('@lingui/react', () => ({
  useLingui: () => ({
    _: (msg: unknown) => msg,
    i18n: {_: (msg: unknown) => msg},
  }),
}))
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
}))
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({}),
}))
jest.mock('react-native-reanimated', () => ({
  useAnimatedRef: () => ({current: null}),
}))
jest.mock('#/lib/hooks/useOpenComposer', () => ({
  useOpenComposer: () => ({openComposer: jest.fn()}),
}))
jest.mock('#/lib/hooks/useSetTitle', () => ({
  useSetTitle: jest.fn(),
}))
jest.mock('#/state/events', () => ({
  listenSoftReset: () => () => {},
}))
jest.mock('#/state/queries/feed', () => ({
  useFeedSourceInfoQuery: jest.fn(),
}))
jest.mock('#/state/queries/post-feed', () => ({
  RQKEY: () => ['post-feed'],
}))
jest.mock('#/state/queries/preferences', () => ({
  usePreferencesQuery: jest.fn(),
}))
jest.mock('#/state/queries/resolve-uri', () => ({
  useResolveUriQuery: jest.fn(),
}))
jest.mock('#/state/queries/util', () => ({
  truncateAndInvalidate: jest.fn(),
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({hasSession: true}),
}))
jest.mock('#/view/com/posts/PostFeed', () => ({
  PostFeed: ({style}: {style?: StyleProp<ViewStyle>}) => {
    capturedPostFeedStyle = style
    return null
  },
}))
jest.mock('#/view/com/util/EmptyState', () => ({
  EmptyState: () => null,
}))
jest.mock('#/view/com/util/error/ErrorScreen', () => ({
  ErrorScreen: () => null,
}))
jest.mock('#/view/com/util/fab/FAB', () => ({
  FAB: () => null,
}))
jest.mock('#/view/com/util/load-latest/LoadLatestBtn', () => ({
  LoadLatestBtn: () => null,
}))
jest.mock('#/alf', () => ({
  atoms: {flex_1: {flex: 1}},
  native: <T,>(style: T) => style,
  useTheme: () => ({palette: {white: '#fff'}}),
}))
jest.mock('#/components/icons/EditBig', () => ({
  EditBig_Stroke2_Corner2_Rounded: () => null,
}))
jest.mock('#/components/icons/Hashtag', () => ({
  HashtagWide_Stroke1_Corner0_Rounded: () => null,
}))
jest.mock('#/components/Layout', () => ({
  Screen: () => null,
  Content: () => null,
}))
jest.mock('#/components/PostFeedSkeleton', () => ({
  PostFeedSkeleton: () => null,
}))
jest.mock('#/features/feedFeedback', () => ({
  FeedFeedbackProvider: ({children}: {children: React.ReactNode}) => children,
  useFeedFeedback: () => ({
    enabled: false,
    feedDescriptor: '',
    onItemSeen: jest.fn(),
  }),
}))
jest.mock('#/screens/CustomFeed/components/CustomFeedHeader', () => ({
  CustomFeedHeader: () => null,
  CustomFeedHeaderSkeleton: () => null,
}))

beforeEach(() => {
  capturedPostFeedStyle = undefined
})

describe('CustomFeedScreenInner', () => {
  it('constrains PostFeed with flex: 1 on native so it stays within the screen viewport below the header', () => {
    render(
      <CustomFeedScreenInner
        preferences={{} as UsePreferencesQueryResponse}
        feedInfo={
          {
            uri: 'at://did:plc:alice/app.bsky.feed.generator/test',
            displayName: 'Test Feed',
            creatorDid: 'did:plc:alice',
            creatorHandle: 'alice.bsky.social',
          } as FeedSourceFeedInfo
        }
        feedParams={undefined}
      />,
    )

    expect(capturedPostFeedStyle).toEqual({flex: 1})
  })
})
