import {act} from 'react'
import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {type app} from '#/lexicons'
import {PostViewCount} from './PostViewCount'

const mockOpen = jest.fn()
const mockClose = jest.fn<void, [callback?: () => void]>()
const mockNavigate = jest.fn()
const mockMetric = jest.fn()
const mockToast = jest.fn()
const mockSetHidePostViewCounts = jest.fn<
  void,
  [hide: boolean, options: {onError: (error: unknown) => void}]
>()
let mockPreferences: {bskyAppState: {hidePostViewCounts?: boolean}} | undefined
let mockPending = false

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({navigate: mockNavigate}),
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({currentAccount: {did: 'did:plc:author'}}),
}))
jest.mock('#/state/queries/preferences', () => ({
  usePreferencesQuery: () => ({data: mockPreferences}),
  useSetHidePostViewCountsMutation: () => ({
    mutate: mockSetHidePostViewCounts,
    isPending: mockPending,
  }),
}))
jest.mock('#/ageAssurance', () => ({
  useAgeAssurance: () => ({
    flags: {hasDeclaredAge: true, isDeclaredUnderAdultAge: false},
    state: {isLoading: false},
  }),
}))
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric, logger: {error: jest.fn()}}),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({atoms: {text: {}, text_contrast_medium: {}}}),
  web: (value: unknown) => value,
}))
jest.mock('#/components/Dialog', () => {
  const {View} = require('react-native') as typeof import('react-native')
  return {
    useDialogControl: () => ({open: mockOpen, close: mockClose}),
    Outer: View,
    ScrollableInner: View,
    Handle: () => null,
  }
})
jest.mock('#/components/Button', () => {
  const {Pressable, Text} =
    require('react-native') as typeof import('react-native')
  type MockButtonProps = Omit<
    React.ComponentProps<typeof Pressable>,
    'children'
  > & {
    label: string
    children: React.ReactNode | ((state: {hovered: boolean}) => React.ReactNode)
  }
  return {
    Button: ({children, label, ...props}: MockButtonProps) => (
      <Pressable
        {...props}
        accessibilityLabel={label}
        accessibilityHint={props.accessibilityHint}>
        {typeof children === 'function' ? children({hovered: false}) : children}
      </Pressable>
    ),
    ButtonText: Text,
  }
})
jest.mock('#/components/forms/Toggle', () => {
  const {Pressable, Text} =
    require('react-native') as typeof import('react-native')
  return {
    Item: ({
      value,
      onChange,
      label,
      ...props
    }: Omit<React.ComponentProps<typeof Pressable>, 'onChange'> & {
      value: boolean
      label: string
      onChange: (value: boolean) => void
    }) => (
      <Pressable
        {...props}
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityHint={undefined}
        accessibilityState={{checked: value}}
        onPress={() => onChange(!value)}
      />
    ),
    LabelText: Text,
    Platform: () => null,
  }
})
jest.mock('#/components/Link', () => {
  const {Text} = require('react-native') as typeof import('react-native')
  return {
    createStaticClickIfUnmodified: (onPress: () => void) => ({onPress}),
    InlineLinkText: ({
      label,
      ...props
    }: React.ComponentProps<typeof Text> & {label: string}) => (
      <Text
        {...props}
        accessibilityLabel={label}
        accessibilityHint={props.accessibilityHint}
        accessibilityRole="link"
      />
    ),
  }
})
jest.mock('#/components/Typography', () => {
  const {Text} = require('react-native') as typeof import('react-native')
  return {Text}
})
jest.mock('#/components/PostControls/util', () => ({
  useFormatPostStatCount: () => (count: number) => String(count),
}))
jest.mock('#/components/Toast', () => ({
  show: (...args: unknown[]) => mockToast(...args),
}))

const post: app.bsky.feed.defs.PostView = {
  uri: 'at://did:plc:author/app.bsky.feed.post/test',
  cid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  author: {did: 'did:plc:author', handle: 'author.test'},
  record: {},
  indexedAt: '2026-12-07T00:00:00.000Z',
  viewCount: 500,
}

const i18n = setupI18n({locale: 'en', messages: {en: {}}})

function TestWrapper({children}: {children: React.ReactNode}) {
  return <I18nProvider i18n={i18n}>{children}</I18nProvider>
}

beforeEach(() => {
  jest.clearAllMocks()
  mockPreferences = {bskyAppState: {}}
  mockPending = false
})

it('keeps the dialog available while counts are toggled off and back on', () => {
  const {rerender} = render(<PostViewCount post={post} />, {
    wrapper: TestWrapper,
  })
  fireEvent.press(screen.getByTestId('postViewCount'))
  expect(mockOpen).toHaveBeenCalledTimes(1)

  fireEvent.press(screen.getByTestId('postViewCountDialogToggle'))
  expect(mockSetHidePostViewCounts).toHaveBeenLastCalledWith(
    true,
    expect.objectContaining({onError: expect.any(Function)}),
  )
  expect(mockMetric).toHaveBeenLastCalledWith('postViewCounts:hide', {
    context: 'interstitial',
  })

  mockPreferences = {bskyAppState: {hidePostViewCounts: true}}
  rerender(<PostViewCount post={post} />)
  expect(screen.queryByTestId('postViewCount')).toBeNull()
  expect(screen.getByTestId('postViewCountDialog')).toBeTruthy()
  fireEvent.press(screen.getByTestId('postViewCountDialogToggle'))
  expect(mockSetHidePostViewCounts).toHaveBeenLastCalledWith(
    false,
    expect.objectContaining({onError: expect.any(Function)}),
  )
  expect(mockMetric).toHaveBeenLastCalledWith('postViewCounts:show', {
    context: 'interstitial',
  })
  expect(mockClose).not.toHaveBeenCalled()

  mockPreferences = {bskyAppState: {hidePostViewCounts: false}}
  rerender(<PostViewCount post={post} />)
  expect(screen.getByTestId('postViewCount')).toBeTruthy()
})

it('navigates to Content & media only after the dialog closes', () => {
  render(<PostViewCount post={post} />, {wrapper: TestWrapper})
  fireEvent.press(screen.getByRole('link', {name: 'Content & media'}))
  expect(mockClose).toHaveBeenCalledTimes(1)
  expect(mockNavigate).not.toHaveBeenCalled()
  act(() => mockClose.mock.calls[0][0]?.())
  expect(mockNavigate).toHaveBeenCalledWith('ContentAndMediaSettings')
})

it('disables the toggle during saving and displays save failures', () => {
  const {rerender} = render(<PostViewCount post={post} />, {
    wrapper: TestWrapper,
  })
  fireEvent.press(screen.getByTestId('postViewCountDialogToggle'))
  act(() => {
    mockSetHidePostViewCounts.mock.calls[0][1].onError(
      new Error('Network request failed'),
    )
  })
  expect(mockToast).toHaveBeenCalledTimes(1)

  mockPending = true
  rerender(<PostViewCount post={post} />)
  fireEvent.press(screen.getByTestId('postViewCountDialogToggle'))
  expect(mockSetHidePostViewCounts).toHaveBeenCalledTimes(1)
})

it('Got it closes without changing the preference', () => {
  render(<PostViewCount post={post} />, {wrapper: TestWrapper})
  fireEvent.press(screen.getByLabelText('Got it'))
  expect(mockClose).toHaveBeenCalledWith()
  expect(mockSetHidePostViewCounts).not.toHaveBeenCalled()
})
