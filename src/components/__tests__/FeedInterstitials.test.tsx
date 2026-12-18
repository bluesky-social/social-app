import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {ProfileGrid} from '#/components/FeedInterstitials'
import type * as bsky from '#/types/bsky'

const mockMetric = jest.fn()
const mockOpenFollowDialog = jest.fn()
let mockGtMobile = true

jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric, logger: {debug: jest.fn()}}),
}))
jest.mock('#/env', () => ({
  IS_IOS: false,
  IS_ANDROID: false,
  IS_WEB: true,
  IS_NATIVE: false,
  IS_WEB_SAFARI: false,
}))
jest.mock('#/state/a11y', () => ({
  useA11y: () => ({screenReaderEnabled: false, reduceMotionEnabled: true}),
}))
jest.mock('#/view/shell/BlockDrawerGesture', () => ({
  BlockDrawerGesture: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy(
    {gap_md: {gap: 12}},
    {get: (target, key) => target[key as keyof typeof target] ?? {}},
  ),
  useTheme: () => ({
    atoms: new Proxy({}, {get: () => ({color: 'black'})}),
    palette: new Proxy({}, {get: () => 'gray'}),
  }),
  useBreakpoints: () => ({gtMobile: mockGtMobile}),
  useGutters: () => ({}),
  web: () => undefined,
  native: () => undefined,
}))
jest.mock('react-native-reanimated', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const animation = {duration: () => animation, delay: () => animation}
  return {
    __esModule: true,
    default: {View},
    FadeIn: animation,
    FadeOut: animation,
    LayoutAnimationConfig: ({children}: {children: React.ReactNode}) =>
      children,
  }
})
jest.mock('@react-navigation/native', () => ({useNavigation: () => ({})}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => ({}),
}))
jest.mock('#/state/queries/feed', () => ({useGetPopularFeedsQuery: jest.fn()}))
jest.mock('#/state/queries/suggested-follows', () => ({
  useSuggestedFollowsByActorWithDismiss: jest.fn(),
}))
jest.mock(
  '#/state/queries/trending/useGetSuggestedUsersForDiscoverQuery',
  () => ({useGetSuggestedUsersForDiscoverQuery: jest.fn()}),
)
jest.mock('#/state/session', () => ({useSession: () => ({})}))
jest.mock('#/components/Dialog', () => ({
  useDialogControl: () => ({open: mockOpenFollowDialog}),
}))
jest.mock('#/components/ProgressGuide/FollowDialog', () => ({
  FollowDialogWithoutGuide: () => null,
}))
jest.mock('#/components/ProgressGuide/List', () => ({
  ProgressGuideList: () => null,
}))
jest.mock('#/components/FeedCard', () => ({}))
jest.mock('#/components/Link', () => ({InlineLinkText: () => null}))
jest.mock('#/components/icons/Arrow', () => ({
  ArrowRight_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/icons/Hashtag', () => ({
  Hashtag_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/icons/Times', () => ({
  TimesLarge_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/components/Button', () => {
  const {Pressable} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Button: ({
      children,
      label,
      onPress,
      tabIndex,
    }: {
      children:
        | React.ReactNode
        | ((state: {hovered: boolean; pressed: boolean}) => React.ReactNode)
      label: string
      onPress: (e: {preventDefault: () => void}) => void
      tabIndex?: -1 | 0
    }) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint=""
        tabIndex={tabIndex}
        onPress={() => onPress({preventDefault: () => {}})}>
        {typeof children === 'function'
          ? children({hovered: false, pressed: false})
          : children}
      </Pressable>
    ),
    ButtonText: ({children}: {children: React.ReactNode}) => children,
    ButtonIcon: () => null,
  }
})
jest.mock('#/components/ProfileCard', () => {
  const {Pressable, Text, View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Link: ({
      profile,
      children,
      tabIndex,
    }: {
      profile: {handle: string}
      children: (state: {hovered: boolean; pressed: boolean}) => React.ReactNode
      tabIndex?: -1 | 0
    }) => (
      <Pressable
        testID={`profileCard-${profile.handle}-link`}
        accessibilityRole="link"
        tabIndex={tabIndex}>
        {children({hovered: false, pressed: false})}
      </Pressable>
    ),
    Outer: View,
    Avatar: () => null,
    Name: ({profile}: {profile: {handle: string}}) => (
      <Text>{profile.handle}</Text>
    ),
    Description: () => null,
    FollowButton: () => null,
    AvatarPlaceholder: () => null,
    NamePlaceholder: () => null,
    DescriptionPlaceholder: () => null,
    FollowButtonPlaceholder: () => null,
  }
})

i18n.loadAndActivate({locale: 'en', messages: {}})

function profiles(count: number) {
  return Array.from({length: count}, (_, i) => ({
    actor: {
      did: `did:plc:user${i}`,
      handle: `user${i}.test`,
    } as bsky.profile.AnyProfileView,
    recId: 'rec',
  }))
}

function renderGrid(
  props: Partial<React.ComponentProps<typeof ProfileGrid>> = {},
) {
  return render(
    <I18nProvider i18n={i18n}>
      <ProfileGrid
        isSuggestionsLoading={false}
        profiles={profiles(10)}
        error={null}
        viewContext="feed"
        {...props}
      />
    </I18nProvider>,
  )
}

function findByRoleDescription(roleDescription: string) {
  return screen.root.findAll(
    node =>
      typeof node.type === 'string' &&
      node.props['aria-roledescription'] === roleDescription,
  )
}

beforeEach(() => {
  jest.clearAllMocks()
  mockGtMobile = true
})

it('shows suggestions in a scrollable gallery on desktop', () => {
  renderGrid()

  const [gallery] = findByRoleDescription('carousel')
  expect(gallery).toHaveProp('aria-label', 'Suggested for you')
  // Six profiles plus the "See more" card, instead of the old three-card grid.
  const slides = findByRoleDescription('slide')
  expect(slides).toHaveLength(7)
  expect(slides[0]).toHaveProp('aria-label', 'user0.test')
  expect(screen.getByText('user5.test')).toBeTruthy()
  expect(screen.queryByText('user6.test')).toBeNull()
})

it('renders the same gallery on mobile', () => {
  mockGtMobile = false
  renderGrid()

  expect(findByRoleDescription('slide')).toHaveLength(7)
})

it('makes only the first slide tab-focusable on web', () => {
  renderGrid()

  expect(screen.getByTestId('profileCard-user0.test-link')).toHaveProp(
    'tabIndex',
    0,
  )
  expect(screen.getByTestId('profileCard-user1.test-link')).toHaveProp(
    'tabIndex',
    -1,
  )
})

it('ends with a card that opens more suggestions', () => {
  renderGrid()

  fireEvent.press(screen.getByRole('button', {name: 'Browse more accounts'}))

  expect(mockOpenFollowDialog).toHaveBeenCalledTimes(1)
  expect(mockMetric).toHaveBeenCalledWith('suggestedUser:seeMore', {
    logContext: 'DiscoverInterstitial',
  })
})

it('dismisses a suggestion', () => {
  const onDismiss = jest.fn()
  renderGrid({onDismiss})

  fireEvent.press(
    screen.getAllByRole('button', {name: 'Dismiss this suggestion'})[1],
  )

  expect(onDismiss).toHaveBeenCalledWith('did:plc:user1')
  expect(mockMetric).toHaveBeenCalledWith('suggestedUser:dismiss', {
    logContext: 'DiscoverInterstitial',
    position: 1,
    suggestedDid: 'did:plc:user1',
    recId: 'rec',
  })
})

it('shows placeholders, not a gallery, while loading', () => {
  renderGrid({isSuggestionsLoading: true, profiles: []})

  expect(screen.getByLabelText('Loading suggested profiles')).toBeTruthy()
  expect(screen.queryByTestId('suggestedFollowsGallery')).toBeNull()
})
